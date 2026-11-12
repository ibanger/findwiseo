import { Link } from 'react-router-dom';
import LegalDraft, { LegalSection, CompanyIdentity } from '../components/LegalDraft.jsx';
import { BRAND, LEGAL_NAME, publishedFact } from '../lib/company.js';

// No grievance officer has been appointed or named, so none is shown. Requests go through the contact form, tagged by topic.
const SECTIONS = [
  { id: 'what', label: 'What this page is for' },
  { id: 'how', label: 'How to contact us' },
  { id: 'include', label: 'What to include' },
  { id: 'next', label: 'What happens next' },
  { id: 'retailer', label: 'Problems with an order' },
  { id: 'company', label: 'Company details' },
];

export default function Grievance() {
  const office = publishedFact('registeredOffice');
  return (
    <LegalDraft
      title="Grievance & legal contact"
      summary={`How to raise a complaint, a privacy request or a legal notice with ${LEGAL_NAME}, the operator of ${BRAND}.`}
      sections={SECTIONS}
    >
      <LegalSection id="what" title="What this page is for">
        <p>Use the contact routes below for:</p>
        <ul>
          <li>complaints about {BRAND}, its content or how we have handled something;</li>
          <li>requests about your personal data: access, correction, erasure, or a complaint about how we process it;</li>
          <li>reports of content on {BRAND} that you believe is unlawful or infringes your rights;</li>
          <li>formal legal notices to {LEGAL_NAME}.</li>
        </ul>
      </LegalSection>

      <LegalSection id="how" title="How to contact us">
        <div className="grievance-routes">
          <Link className="grievance-route" to="/contact?topic=grievance">
            <strong>Complaint or grievance</strong>
            <span>Opens the contact form with this topic selected</span>
          </Link>
          <Link className="grievance-route" to="/contact?topic=privacy">
            <strong>Privacy or personal data request</strong>
            <span>Opens the contact form with this topic selected</span>
          </Link>
          <Link className="grievance-route" to="/contact?topic=legal">
            <strong>Legal notice</strong>
            <span>Opens the contact form with this topic selected</span>
          </Link>
        </div>
        {office ? (
          <p>Legal notices may also be sent by post to our registered office: {office.value}.</p>
        ) : null}
        <p>
          If you have an account, you can download or delete your data yourself at any time from your{' '}
          <Link to="/profile">profile</Link>.
        </p>
      </LegalSection>

      <LegalSection id="include" title="What to include">
        <ul>
          <li>your name and an email address where we can reply;</li>
          <li>what your complaint or request is about, with the page address (URL) where relevant;</li>
          <li>for a data request, the email address of your {BRAND} account;</li>
          <li>what you would like us to do.</li>
        </ul>
        <p>We may ask you to confirm your identity before acting on a request about an account.</p>
      </LegalSection>

      <LegalSection id="next" title="What happens next">
        <p>
          We review every message sent through the form and reply to the email address you give us.
        </p>
      </LegalSection>

      <LegalSection id="retailer" title="Problems with an order">
        <p>
          {BRAND} does not sell products. Questions about an order, delivery, return, refund or warranty must go to the retailer
          you bought from, who is responsible for the sale. If a listing on {BRAND} was wrong, please tell us so we can correct it.
        </p>
      </LegalSection>

      <LegalSection id="company" title="Company details">
        <CompanyIdentity />
      </LegalSection>
    </LegalDraft>
  );
}
