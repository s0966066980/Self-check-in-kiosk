import type { IdentityDocument } from "./flowTypes";

export const mockIdentityDocument: IdentityDocument = {
  fullName: "CHEN YU-LIN",
  documentType: "passport",
  documentNumber: "P****7812",
  nationality: "TWN",
  birthDate: "1992-04-18",
  expiresAt: "2031-09-24",
  verificationStatus: "accepted",
  scanId: "mock-scan",
};

export const mockConfirmationCode = "KIOSK-20260708";
