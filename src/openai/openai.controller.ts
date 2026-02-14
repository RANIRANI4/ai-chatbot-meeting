import { Controller, Post, Body } from '@nestjs/common';
import { OpenaiService } from './openai.service';
import { SendMessageDto } from './chat.dto';

@Controller('chat')
export class OpenaiController {
  constructor(private readonly openaiService: OpenaiService) {}

  @Post('threads')
  async createThread() {
    const threadId = await this.openaiService.createThread();
    return { threadId };
  }

  @Post('message')
  async sendMessage(@Body() dto: SendMessageDto) {
    const response = await this.openaiService.sendMessage(
      dto.threadId,
      dto.content,
    );
    return { response };
  }
}
