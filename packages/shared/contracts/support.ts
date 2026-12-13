export interface SupportImage { mime_type: string; width: number; height: number }
export interface SupportMessage {
  id: string;
  text: string;
  created_at: string;
  sender: 'customer' | 'operator';
  status: 'saved';
  read_at: string | null;
  image: SupportImage | null;
}
export interface SupportResponse { messages: SupportMessage[]; operator_connected: boolean }
export interface SupportMessageRequest { text?: string; image_base64?: string }
export interface SupportReadRequest { message_ids: string[] }
