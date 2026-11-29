export type UploadInstruction = {
  url: string;
  method: "PUT";
  /** Zaglavlja koja klijent MORA poslati (ulaze u potpis). */
  headers: Record<string, string>;
};

export interface StorageDriver {
  readonly name: string;
  createUploadUrl(o: {
    key: string;
    contentType: string;
    size: number;
    expiresIn: number;
  }): Promise<UploadInstruction>;
  createDownloadUrl(o: {
    key: string;
    contentType: string;
    fileName: string;
    expiresIn: number;
  }): Promise<string>;
  stat(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
  /** Origin koji browser kontaktira direktno (za CSP connect-src). null = isti origin. */
  readonly browserOrigin: string | null;
}

/** Ključ objekta: samo bezbedni karakteri, bez "..". Generiše ga server, nikad korisnik. */
export const SAFE_KEY = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/;
