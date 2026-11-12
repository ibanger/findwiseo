// Contact-form topics. Must match CONTACT_TOPICS in server/src/validation/schemas.js: the topic is stored with the
// support ticket, so complaints, privacy requests and legal notices can be tracked in the admin panel.
export const CONTACT_TOPICS = [
  { value: 'general', label: 'General question or feedback' },
  { value: 'partnership', label: 'Partnership or retailer enquiry' },
  { value: 'privacy', label: 'Privacy or personal data request' },
  { value: 'grievance', label: 'Complaint or grievance' },
  { value: 'legal', label: 'Legal notice' },
];
export const MESSAGE_LIMIT = 3000;

export function initialTopic(param) {
  return CONTACT_TOPICS.some((t) => t.value === param) ? param : 'general';
}
