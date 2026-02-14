export class CreateThreadDto {}

export class SendMessageDto {
  threadId: string;
  content: string;
}
