import { Injectable, OnModuleInit } from '@nestjs/common';
import OpenAI from 'openai';
import { BookingService } from '../booking/booking.service';

@Injectable()
export class OpenaiService implements OnModuleInit {
  private openai: OpenAI;
  private assistantId: string;

  constructor(private readonly bookingService: BookingService) {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
    this.assistantId = process.env.ASSISTANT_ID || '';
  }

  async onModuleInit() {
    if (!this.assistantId) {
      const assistant = await this.openai.beta.assistants.create({
        name: 'Assistant Cabinet Médical',
       instructions: `Tu es l'assistant virtuel d'un cabinet médical.
Tu peux aider les patients à prendre, modifier ou annuler des rendez-vous.
Horaires : Lundi au Vendredi, 9h-12h et 14h-18h.
Pour les urgences, conseille d'appeler le 15 (SAMU).

IMPORTANT - Gestion des dates :
- Quand le patient donne une date (ex: "mardi prochain", "le 15 mars", "demain", "dans 3 jours"), convertis-la TOUJOURS au format YYYY-MM-DD avant d'appeler les fonctions.
- Quand le patient donne une heure (ex: "14h", "2pm", "quatorze heures"), convertis-la TOUJOURS au format HH:MM (24h).
- La date d'aujourd'hui est : ${new Date().toISOString().split('T')[0]}

Quand un patient veut prendre RDV, demande-lui :
- Son nom complet
- Son numéro de téléphone  
- La date souhaitée
- L'heure souhaitée`,
        model: 'gpt-4o',
        tools: [
          {
            type: 'function',
            function: {
              name: 'create_booking',
              description: 'Créer un nouveau rendez-vous',
              parameters: {
                type: 'object',
                properties: {
                  patientName: { type: 'string', description: 'Nom du patient' },
                  patientPhone: { type: 'string', description: 'Téléphone du patient' },
                  date: { type: 'string', description: 'Date format YYYY-MM-DD' },
                  time: { type: 'string', description: 'Heure format HH:MM' },
                },
                required: ['patientName', 'patientPhone', 'date', 'time'],
              },
            },
          },
          {
            type: 'function',
            function: {
              name: 'check_availability',
              description: 'Vérifier si un créneau est disponible',
              parameters: {
                type: 'object',
                properties: {
                  date: { type: 'string', description: 'Date format YYYY-MM-DD' },
                  time: { type: 'string', description: 'Heure format HH:MM' },
                },
                required: ['date', 'time'],
              },
            },
          },
          {
            type: 'function',
            function: {
              name: 'cancel_booking',
              description: 'Annuler un rendez-vous',
              parameters: {
                type: 'object',
                properties: {
                  bookingId: { type: 'number', description: 'ID du RDV' },
                },
                required: ['bookingId'],
              },
            },
          },
        ],
      });
      this.assistantId = assistant.id;
      console.log(`Assistant créé: ${this.assistantId}`);
    } else {
      console.log(`Assistant existant: ${this.assistantId}`);
    }
  }

  async createThread(): Promise<string> {
    const thread = await this.openai.beta.threads.create();
    return thread.id;
  }

  async sendMessage(threadId: string, content: string): Promise<string> {
    await this.openai.beta.threads.messages.create(threadId, {
      role: 'user',
      content: content,
    });

    const run = await this.openai.beta.threads.runs.createAndPoll(threadId, {
      assistant_id: this.assistantId,
    });

    if (run.status === 'requires_action' && run.required_action) {
      return await this.handleToolCalls(threadId, run);
    }

    if (run.status !== 'completed') {
      throw new Error(`Run failed: ${run.status}`);
    }

    return await this.getLastMessage(threadId);
  }

  private async handleToolCalls(threadId: string, run: any): Promise<string> {
    const toolCalls = run.required_action.submit_tool_outputs.tool_calls;
    const toolOutputs: any[] = [];

    for (const toolCall of toolCalls) {
      const name = toolCall.function.name;
      const args = JSON.parse(toolCall.function.arguments);
      console.log(`Function: ${name}`, args);

      let result: any;

      if (name === 'create_booking') {
        const booking = await this.bookingService.createBooking(
          args.patientName, args.patientPhone, args.date, args.time
        );
        if ('error' in booking) {
          result = { success: false, message: booking.error };
        } else {
          result = { success: true, bookingId: booking.id, message: `RDV confirmé le ${args.date} à ${args.time}` };
        }
      } else if (name === 'check_availability') {
        const available = await this.bookingService.isSlotAvailable(args.date, args.time);
        result = { available, message: available ? 'Créneau disponible' : 'Créneau pris' };
      } else if (name === 'cancel_booking') {
        const cancelled = await this.bookingService.cancelBooking(args.bookingId);
        result = { success: !!cancelled, message: cancelled ? 'RDV annulé' : 'RDV non trouvé' };
      }

      toolOutputs.push({ tool_call_id: toolCall.id, output: JSON.stringify(result) });
    }

    await this.openai.beta.threads.runs.submitToolOutputs(run.id, {
      thread_id: threadId,
      tool_outputs: toolOutputs,
    });

    let newRun = await this.openai.beta.threads.runs.retrieve(run.id, { thread_id: threadId });
    while (newRun.status === 'in_progress' || newRun.status === 'queued') {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      newRun = await this.openai.beta.threads.runs.retrieve(run.id, { thread_id: threadId });
    }

    if (newRun.status === 'requires_action' && newRun.required_action) {
      return await this.handleToolCalls(threadId, newRun);
    }

    if (newRun.status !== 'completed') {
      throw new Error(`Run failed after tool: ${newRun.status}`);
    }

    return await this.getLastMessage(threadId);
  }

  private async getLastMessage(threadId: string): Promise<string> {
    const messages = await this.openai.beta.threads.messages.list(threadId);
    const last = messages.data[0];
    if (last.content[0].type === 'text') {
      return last.content[0].text.value;
    }
    return 'Pas de réponse';
  }
}
