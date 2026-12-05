export type Session = { id: number; login: string; name: string };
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
