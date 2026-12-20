export const PROGRAMME_NAME = 'Vidhya Vidhai Daily Records';
export const PROGRAMME_TIMEZONE = 'Asia/Kolkata';

export const DISTRICT_OPTIONS = [
  'Cuddalore',
  'Nagapattinam',
  'Sivaganga',
  'Other',
] as const;

export const ACTIVITY_TYPE_OPTIONS = [
  'Voice Record',
  'Classroom Session',
  'School Visit',
  'Teacher Check-in',
  'Event / Workshop',
  'Parent / Community Call',
  'Other',
] as const;

export const LANGUAGE_OPTIONS = [
  'Tamil',
  'English',
  'Hindi',
  'Telugu',
  'Kannada',
  'Other',
] as const;

export const MAX_ATTACHMENTS_PER_RECORD = 5;
export const DEFAULT_MAX_UPLOAD_MB = 15;

export const RECORD_EXPORT_HEADERS = [
  'Submission ID',
  'Record Date',
  'Facilitator Name',
  'Facilitator Email',
  'District',
  'School Name',
  'UDISE Code',
  'Activity Type',
  'Grade / Class',
  'Students / Participants',
  'Language',
  'Summary / Notes',
  'Follow-up Needed',
  'Follow-up Details',
  'Attachment Link(s)',
  'External Link',
  'Submitted at (IST)',
  'Status',
] as const;
