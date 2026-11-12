// Contact-form topics. The chosen topic is added to the start of the message, so the existing /api/contact endpoint
// (name, email, message; message up to 3000 characters) needs no change.
export const CONTACT_TOPICS = [
  { value: 'general', label: 'General question or feedback' },
  { value: 'partnership', label: 'Partnership or retailer enquiry' },
  { value: 'privacy', label: 'Privacy or personal data request' },
  { value: 'grievance', label: 'Complaint or grievance' },
  { value: 'legal', label: 'Legal notice' },
];
export const MESSAGE_LIMIT = 3000;

export function topicPrefix(value) {
  const topic = CONTACT_TOPICS.find((t) => t.value === value) || CONTACT_TOPICS[0];
  return `Topic: ${topic.label}\n\n`;
}

export function initialTopic(param) {
  return CONTACT_TOPICS.some((t) => t.value === param) ? param : 'general';
}
