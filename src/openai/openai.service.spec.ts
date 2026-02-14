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
Tu réponds aussi aux questions sur les horaires et services.
Horaires : Lundi au Vendredi, 9h-12h et 14h-18h.
Pour les urgences, conseille d'appeler le 15 (SAMU).

Quand un patient veut prendre RDV, demande-lui :
- Son nom complet
- Son numéro de téléphone
- La date souhaitée (format YYYY-MM-DD)
- L'heure souhaitée (format HH:MM)

Utilise les fonctions disponibles pour créer ou vérifier les RDV.`,
        model: 'gpt-4o',
        tools: [
          {
            type: 'function',
            function: {
              name: 'create_booking',
              description: 'Créer un nouveau rendez-vous pour un patient',
              parameters: {
                type: 'object',
                properties: {
                  patientName: {
                    type: 'string',
                    description: 'Nom complet du patient',
                  },
                  patientPhone: {
                    type: 'string',
                    description: 'Numéro de téléphone du patient',
                  },
                  date: {
                    type: 'string',
                    description: 'Date du RDV au format YYYY-MM-DD',
                  },
                  time: {
                    type: 'string',
                    description: 'Heure du RDV au format HH:MM',
                  },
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
                  date: {
                    type: 'string',
                    description: 'Date au format YYYY-MM-DD',
                  },
                  time: {
                    type: 'string',
                    description: 'Heure au format HH:MM',
                  },
                },
                required: ['date', 'time'],
              },
            },
          },
          {
            type: 'function',
            function: {
              name: 'cancel_booking',
              description: 'Annuler un rendez-vous existant',
              parameters: {
                type: 'object',
                properties: {
                  bookingId: {
                    type: 'number',
                    description: 'ID du rendez-vous à annuler',
                  },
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

    let run = await this.openai.beta.threads.runs.create(threadId, {
      assistant_id: this.assistantId,
    });

    run = await this.waitForRun(threadId, run.id);

    if (run.status === 'requires_action') {
      run = await this.handleToolCalls(threadId, run);
    }

    if (run.status !== 'completed') {
      console.log('Run details:', JSON.stringify(run, null, 2));
      throw new Error(`Assistant run failed: ${run.status}`);
    }

    const messages = await this.openai.beta.threads.messages.list(threadId);
    const lastMessage = messages.data[0];

    if (lastMessage.content[0].type === 'text') {
      return lastMessage.content[0].text.value;
    }

    return 'Désolé, je n\'ai pas pu générer de réponse.';
  }

  private async waitForRun(threadId: string, runId: string): Promise<any> {
    let run = await this.openai.beta.threads.runs.retrieve(threadId, { run_id: runId } as any);
    
    while (run.status === 'in_progress' || run.status === 'queued') {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      run = await this.openai.beta.threads.runs.retrieve(threadId, { run_id: runId } as any);
    }
    
    return run;
  }

  private async handleToolCalls(threadId: string, run: any): Promise<any> {
    const toolCalls = run.required_action.submit_tool_outputs.tool_calls;
    const toolOutputs: any[] = [];

    for (const toolCall of toolCalls) {
      const functionName = toolCall.function.name;
      const args = JSON.parse(toolCall.function.arguments);

      console.log(`Function called: ${functionName}`, args);

      let result: any;

      switch (functionName) {
        case 'create_booking':
          const booking = await this.bookingService.createBooking(
            args.patientName,
            args.patientPhone,
            args.date,
            args.time,
          );
          result = {
            success: true,
            bookingId: booking.id,
            message: `RDV confirmé pour ${args.patientName} le ${args.date} à ${args.time}`,
          };
          break;

        case 'check_availability':
          const available = await this.bookingService.isSlotAvailable(
            args.date,
            args.time,
          );
          result = {
            available,
            message: available
              ? `Le créneau du ${args.date} à ${args.time} est disponible`
              : `Le créneau du ${args.date} à ${args.time} est déjà pris`,
          };
          break;

        case 'cancel_booking':
          const cancelled = await this.bookingService.cancelBooking(args.bookingId);
          result = {
            success: !!cancelled,
            message: cancelled
              ? `RDV #${args.bookingId} annulé avec succès`
              : `RDV #${args.bookingId} non trouvé`,
          };
          break;

        default:
          result = { error: 'Fonction inconnue' };
      }

      toolOutputs.push({
        tool_call_id: toolCall.id,
        output: JSON.stringify(result),
      });
    }

    await this.openai.beta.threads.runs.submitToolOutputs(
      run.id,
      { thread_id: threadId, tool_outputs: toolOutputs } as any,
    );

    return await this.waitForRun(threadId, run.id);
  }
}