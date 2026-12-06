export interface RegistrationOptions { branch: { id: string; name: string; code: string }; hybridFormVersion?: number }
export type SignaturePoint = [x: number, y: number];
export type RegistrationSignature = SignaturePoint[][];
export interface HybridFormAnswers {
 age: number; relationshipStatus: string; health: Record<string, string>;
 healthDetails: string; referral: string; referralOther: string;
 responses?: Record<string, string>;
 medication?: string;
 medicationDetails?: string;
 surgery?: string;
}
export interface RegistrationDetails {
 photo?: string;
 signature?: RegistrationSignature;
 formAnswers?: HybridFormAnswers;
 name: string; phone: string; email: string; ic: string; dob: string; gender: string; address: string;
 emergencyName: string; emergencyPhone: string; notes: string; consent: boolean; company: string;
}
export interface RegistrationRequest {
 photo?: string;
 signature?: RegistrationSignature | null;
 formAnswers?: HybridFormAnswers;
 id: string; branchId: string; planId: string | null; name: string; phone: string; email: string; ic: string; dob: string | null;
 gender: string; address: string; emergencyName: string; emergencyPhone: string; notes: string;
 checkedInAt: string; status: 'PENDING' | 'APPROVED' | 'DECLINED'; memberId: string | null;
}
