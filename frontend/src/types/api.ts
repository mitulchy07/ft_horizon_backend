export type Session = {
  id: number;
  login: string;
  name: string;
  accountId?: number;
  username?: string;
  email?: string | null;
  intraLogin?: string | null;
  identityProvider?: "local" | "42";
  verified42Role?: "student" | "staff" | null;
};
export type AccountProfile = {
  username: string;
  email: string | null;
  address: string | null;
  phone: string | null;
  linked42Login: string | null;
};
export type Campus = { id: number; name: string; city: string | null; country: string | null };
export type StudentImage = {
  link?: string | null;
  versions?: Record<string, string | null> | null;
};
export type Student = Session & {
  image?: string | null;
  imageDetails?: StudentImage | null;
  status: string | null;
  level: number | null;
  campus?: Pick<Campus, "id" | "name" | "country">[];
  skills?: { id: number; name: string; level: number }[];
};
export type Project = { id: number; name?: string; score: number | null; validated: boolean | null; marked_at?: string | null };
