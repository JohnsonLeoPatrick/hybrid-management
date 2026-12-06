import type { RegistrationDetails } from '@/types/onboarding';
import hybridForm from './hybrid-google-form.json';
import { validateRegistrationPhoto } from './registration-photo';
import { today } from './utils';

export const REGISTRATION_ORIGIN = 'https://register.hybridcombativegym.com';

export const HEALTH_QUESTIONS = [
 ['heart', 'Have you ever had any heart condition, heart disease, heart attack or a family history of heart-related illnesses?'],
 ['chestPain', 'Do you feel any discomfort or pain when performing physical activities or exercising?'],
 ['dizziness', 'Have you ever experienced dizziness, fainting, shortness of breath or loss of balance during while exercising or being active?'],
 ['diabetes', 'Do you have diabetes or suffer from high blood pressure?'],
 ['asthma', 'Do you suffer from asthma?'],
 ['joint', 'Do you have any bone or joint condition that might worsen with increased physical activity?'],
 ['otherHealth', 'Do you have any health issues, injuries or medications that could stop you from exercising?'],
] as const;
export const REFERRAL_OPTIONS = ['I live nearby', 'Google', 'Family/Friends', 'Social media', 'Other'] as const;

export const GUARDIAN_CONTACT = '1407106604';
export const GUARDIAN_PERMISSION = '1846661132';
export const MEDICATION_QUESTION = 'Are you currently taking any medication?';
export const SURGERY_QUESTION = 'Have you had any surgery or operation?';
export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 180;
export const MAX_SIGNATURE_POINTS = 1024;

export function isBsdRegistration(branchCode: string) {
 return ['52200', 'bd', 'bsd'].includes(branchCode.toLowerCase());
}

export function registrationAge(dob: string, date = today()) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob < '1900-01-01' || dob > date) return null;
 const birthday = new Date(dob);
 if (Number.isNaN(birthday.getTime()) || birthday.toISOString().slice(0, 10) !== dob) return null;
 return Number(date.slice(0, 4)) - Number(dob.slice(0, 4)) - Number(date.slice(5) < dob.slice(5));
}

export function validateHybridRegistration(details: RegistrationDetails, bsd = false) {
 const invalid = validateRegistration(details);
 if (invalid) return invalid;
 const photoError = validateRegistrationPhoto(details.photo);
 if (photoError) return photoError;
 if (!details.email) return 'Enter your email address.';
 const calculatedAge = bsd ? registrationAge(details.dob) : null;
 if (bsd ? calculatedAge === null : !/^\d{4}-\d{2}-\d{2}$/.test(details.dob) || Number.isNaN(Date.parse(details.dob)) || details.dob < '1900-01-01' || details.dob > new Date().toISOString().slice(0, 10)) return 'Enter a valid date of birth.';
 if (!details.address.trim()) return 'Enter your current address.';
 if (!['Male', 'Female'].includes(details.gender)) return 'Select your gender.';
 if (!/^\d{7,20}$/.test(details.emergencyPhone.replace(/\D/g, ''))) return 'Enter a valid emergency contact number.';
 const answers = details.formAnswers;
 const age = bsd ? calculatedAge : answers?.age;
 if (!answers || age == null || !Number.isInteger(age) || age < (bsd ? 0 : 1) || age > 125) return 'Enter a valid age.';
 if (HEALTH_QUESTIONS.some(([key]) => !['Yes', 'No'].includes(answers.health[key]))) return 'Answer every health background question.';
 if (bsd) {
  if (!details.ic.trim() || details.ic.length > 40) return 'Enter your IC or passport number (up to 40 characters).';
  if (!['Yes', 'No'].includes(answers.medication || '')) return 'Answer the medication question.';
  if (answers.medication === 'Yes' && !answers.medicationDetails?.trim()) return 'List the medication you are taking.';
  if ((answers.medicationDetails?.length || 0) > 1000) return 'Keep your medication list to 1,000 characters or fewer.';
  if (!['Yes', 'No'].includes(answers.surgery || '')) return 'Answer the surgery or operation question.';
  if (age <= 17) {
   const guardian = answers.responses;
   if (!guardian?.[`${GUARDIAN_CONTACT}.name`]?.trim()) return 'Enter your Parent/Guardian’s name.';
   if (!/^\d{7,20}$/.test(guardian[`${GUARDIAN_CONTACT}.phone`]?.replace(/\D/g, '') || '')) return 'Enter a valid Parent/Guardian phone number.';
   if (guardian[GUARDIAN_PERMISSION] !== 'Yes') return 'Confirm that your Parent/Guardian has given permission.';
  }
  if (!details.signature?.some(stroke => stroke.some(([x, y]) => x !== stroke[0][0] || y !== stroke[0][1]))) return 'Draw your signature before submitting.';
 }
 if (!REFERRAL_OPTIONS.includes(answers.referral as typeof REFERRAL_OPTIONS[number])) return 'Tell us how you found out about Hybrid Combative Academy and Gym.';
 if (answers.referral === 'Other' && !answers.referralOther.trim()) return 'Please specify how you found out about Hybrid.';
 for (const field of hybridForm.fields.filter(field => field.required && !['835335530','1816972513','1390327371','1034751384','260300504','1298609699','1170131668'].includes(field.id) && !field.label.includes('?'))) {
  if (!field.options.includes(answers.responses?.[field.id] || '')) return `Please answer: ${field.label}`;
 }
 return '';
}

export function validateRegistration(details: RegistrationDetails) {
 if (details.name.trim().length < 2 || details.name.length > 120) return 'Enter your full name (2–120 characters).';
 if (!/^\d{7,20}$/.test(details.phone.replace(/\D/g, ''))) return 'Enter a valid phone number.';
 if (details.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) return 'Enter a valid email address.';
 if (!details.consent) return 'Please agree to let the academy use these details for your registration.';
 return '';
}

export function registrationLink(origin: string, branchCode: string) {
 const url = new URL(origin);
 if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter a valid website URL.');
 if (!/^[a-z0-9]{2,8}$/i.test(branchCode)) throw new Error('Invalid branch code.');
 return new URL(`/join/${isBsdRegistration(branchCode) ? 'bsd' : branchCode.toLowerCase()}`, url.origin).toString();
}
