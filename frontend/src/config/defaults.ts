export const PROGRAMME_NAME = 'One Millennials Voice · Daily Records';
export const PROGRAMME_TIMEZONE = 'Asia/Kolkata';
export const GOOGLE_SHEET_RECORDS_URL =
  'https://docs.google.com/spreadsheets/d/10ovTU2TAQTcTq5Z775V5R1AvddxddljhEMxHWBP6Aqc/edit#gid=1997482599';

export const DISTRICT_OPTIONS = [
  'Nagapattinam',
  'Cuddalore',
  'Sivagangai',
] as const;

export const MAX_FILES_PER_RECORD = 25;
export const MAX_FILE_SIZE_MB = 20;

export const RECORD_EXPORT_HEADERS = [
  'Submission ID',
  'Date',
  'Facilitator Name',
  'Facilitator Email',
  'District',
  'Duration (HH:MM)',
  'No. of Voice Recordings Collected',
  'Remarks',
  'Submitted Date (IST)',
  'Status',
  'Upload Folder Link',
  'Uploaded Files',
] as const;
