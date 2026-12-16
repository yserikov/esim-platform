export type AdminOverview = { users: number; support_threads: number };

export type AdminUser = { id: string; email: string; display_name: string; created_at: string };
export type AdminUsers = { data: AdminUser[]; has_more: boolean };

export type AdminSupport = {
  data: Array<{
    id: string;
    text: string;
    created_at: string;
    sender: 'customer' | 'operator';
    image: { mime_type: string; width: number; height: number } | null;
  }>;
};
