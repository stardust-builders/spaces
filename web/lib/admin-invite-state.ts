export interface ShareableInvite { code: string; link: string; message: string }
export interface InviteCreation { invites: ShareableInvite[]; error?: string }
