import { Link } from 'react-router-dom';
import LegalDraft, { LegalSection, CompanyIdentity } from '../components/LegalDraft.jsx';
import { BRAND, LEGAL_NAME } from '../lib/company.js';

// Every factual statement here describes what the software actually does. Keep it in step with the code.
const SECTIONS = [
  { id: 'who', label: 'Who is responsible' },
  { id: 'collect', label: 'Information we collect' },
  { id: 'account', label: 'Accounts and registration' },
  { id: 'use', label: 'How we use information' },
  { id: 'cookies', label: 'Cookies, storage and analytics' },
  { id: 'auth', label: 'Sign-in and authentication' },
  { id: 'providers', label: 'Service providers' },
  { id: 'sharing', label: 'Sharing and disclosure' },
  { id: 'retention', label: 'How long we keep it' },
  { id: 'rights', label: 'Your rights and choices' },
  { id: 'security', label: 'Security' },
  { id: 'children', label: 'Children' },
  { id: 'grievance', label: 'Questions and complaints' },
  { id: 'updates', label: 'Updates to this policy' },
];

export default function Privacy() {
  return (
    <LegalDraft
      title="Privacy Policy"
      summary={`How ${LEGAL_NAME} collects, uses and protects personal data when you use ${BRAND}.`}
      sections={SECTIONS}
    >
      <LegalSection id="who" title="Who is responsible">
        <p>
          {BRAND} is operated by {LEGAL_NAME}, which decides how and why personal data on {BRAND} is processed. In this
          policy, "we" and "us" mean {LEGAL_NAME}.
        </p>
        <CompanyIdentity />
      </LegalSection>

      <LegalSection id="collect" title="Information we collect">
        <p>You can browse, search, compare and read deals without an account. We collect:</p>
        <ul>
          <li><strong>Offer clicks:</strong> when you open a retailer offer, we record the time, the offer, your account if you are signed in, your browser type, and a keyed one-way hash of your IP address. The IP address itself is not stored.</li>
          <li><strong>Messages:</strong> what you send through the contact form, including your name and email address.</li>
          <li><strong>Assistant questions:</strong> the text of questions you ask the AI shopping assistant. We do not store questions or answers. We keep only daily counts of assistant requests.</li>
          <li><strong>Technical requests:</strong> like any website, our servers receive your IP address and browser details with each request, and use them to deliver the page and to limit abuse.</li>
        </ul>
      </LegalSection>

      <LegalSection id="account" title="Accounts and registration">
        <p>If you create an account, we also hold:</p>
        <ul>
          <li><strong>Account details:</strong> display name, email address, whether you have confirmed it, and your password, stored only as a bcrypt hash. We never store the password itself.</li>
          <li><strong>Google sign-in:</strong> if you sign in with Google, we receive your Google account identifier, email address, whether Google has verified it, and your name. We do not receive your Google password.</li>
          <li><strong>Preferences:</strong> shopping country, currency for price estimates, and whether you want price alert emails.</li>
          <li><strong>Your activity:</strong> wishlist items and price alerts you create.</li>
          <li><strong>Emails we send you:</strong> a record of each one (type, subject, status and time).</li>
        </ul>
      </LegalSection>

      <LegalSection id="use" title="How we use information">
        <p>We use personal data only to:</p>
        <ul>
          <li>create and run your account and keep you signed in;</li>
          <li>send the emails you ask for: address confirmation, password reset and price alerts;</li>
          <li>answer messages, complaints and requests;</li>
          <li>record offer clicks so that we can report affiliate referrals and commissions;</li>
          <li>prevent abuse, limit request rates and keep the website secure;</li>
          <li>meet our legal obligations.</li>
        </ul>
        <p>We do not sell personal data, and we do not use it for advertising profiles.</p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies, storage and analytics">
        <ul>
          <li><code>fw_session</code>: keeps you signed in. It is HttpOnly and SameSite=Strict, and is set only when you sign in.</li>
          <li><code>fw_csrf</code>: protects forms against cross-site request forgery.</li>
          <li><code>fw_oauth_google</code>: set for up to 10 minutes while you sign in with Google, to protect that sign-in.</li>
          <li>Browser storage (localStorage) remembers your comparison list and shopping country on this device. It is not sent to us.</li>
        </ul>
        <p>
          {BRAND} uses no advertising cookies and no analytics or tracking tools. If that changes, we will update this policy
          before it does. Retailer and affiliate-network websites you visit from {BRAND} set their own cookies under their own
          policies.
        </p>
      </LegalSection>

      <LegalSection id="auth" title="Sign-in and authentication">
        <p>
          You can sign in with an email address and password, or with Google. Resetting your password signs your account out
          everywhere. Links for confirming your email address expire after 24 hours, and password-reset links expire
          after 1 hour.
        </p>
      </LegalSection>

      <LegalSection id="providers" title="Service providers">
        <p>We use these companies to run {BRAND}. They receive only what they need for their task:</p>
        <ul>
          <li><strong>Vercel Inc. (United States):</strong> hosts and serves the website's pages. It receives the technical request details that every website visit sends.</li>
          <li><strong>Resend (United States):</strong> delivers our emails. It receives your email address and the content of emails we send you.</li>
          <li><strong>Google (Gemini API):</strong> receives your assistant question, the earlier turns of that conversation and {BRAND} product data, in order to write the answer. Depending on the service terms that apply, Google may use this content to improve its products, and its reviewers may read it. Please do not include personal information in questions.</li>
          <li><strong>Google (sign-in):</strong> if you choose to sign in with Google, Google confirms your identity to us under its own privacy policy.</li>
          <li><strong>Cuelinks (affiliate network, India):</strong> when you open an offer, the retailer address and a click reference are sent to Cuelinks to create a tracked link. Your name and email address are not sent. Cuelinks and the retailer then receive your visit under their own privacy policies.</li>
        </ul>
        <p>
          Some of these providers process data outside India. We will list where account data is stored once its hosting has
          been chosen.
        </p>
      </LegalSection>

      <LegalSection id="sharing" title="Sharing and disclosure">
        <p>We share personal data only:</p>
        <ul>
          <li>with the service providers listed above, for the purposes described;</li>
          <li>when the law requires it, or to respond to a valid request from a government authority or court;</li>
          <li>to protect the rights, safety or property of our users, ourselves or others, including to prevent fraud;</li>
          <li>with a buyer or successor if the business is transferred, in which case this policy continues to apply to your data.</li>
        </ul>
      </LegalSection>

      <LegalSection id="retention" title="How long we keep it">
        <ul>
          <li>Account data, wishlist items, alerts and preferences are kept until you delete your account.</li>
          <li>When you delete your account, your account, wishlist, alerts, preferences and records of emails to you are removed, and you are signed out everywhere. Click records are kept without any link to you.</li>
          <li>Email-confirmation and password-reset links expire after 24 hours and 1 hour.</li>
          <li>Assistant questions are not stored.</li>
        </ul>
        <p>
          We have not yet set fixed retention periods for click records, contact messages and email logs. Until we do, you can
          ask us to delete your contact messages through the <Link to="/grievance">grievance contact</Link>.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="Your rights and choices">
        <ul>
          <li><strong>Access:</strong> download all data linked to your account from <Link to="/profile">your profile</Link>, as a JSON file.</li>
          <li><strong>Correction:</strong> change your name and preferences in your profile, and remove wishlist items and alerts.</li>
          <li><strong>Erasure:</strong> delete your account from your profile at any time.</li>
          <li><strong>Emails:</strong> stop price alert emails with the link in any alert email, or in your profile.</li>
          <li><strong>Complaints and other requests:</strong> contact us as described below.</li>
        </ul>
        <p>
          You may have further rights under Indian law, including the Digital Personal Data Protection Act, 2023, as its
          provisions come into force. We will respond to requests made under that law.
        </p>
      </LegalSection>

      <LegalSection id="security" title="Security">
        <p>The measures {BRAND} uses today are:</p>
        <ul>
          <li>passwords stored only as bcrypt hashes;</li>
          <li>sign-in cookies that are HttpOnly and SameSite=Strict, and invalidated when the password is reset;</li>
          <li>a CSRF token on every request that changes data;</li>
          <li>rate limits on sign-in, registration, the contact form and the assistant;</li>
          <li>one-time links stored only as hashes;</li>
          <li>IP addresses in click records stored only as keyed hashes.</li>
        </ul>
        <p>No system is completely secure, and we cannot guarantee that data will never be accessed without permission.</p>
      </LegalSection>

      <LegalSection id="children" title="Children">
        <p>
          {BRAND} accounts are intended for people aged 18 or over. Please do not create an account if you are under 18. If you
          believe a child has created an account, contact us and we will delete it.
        </p>
      </LegalSection>

      <LegalSection id="grievance" title="Questions and complaints">
        <p>
          For questions about this policy, requests about your data, or complaints about how we handle it, use the{' '}
          <Link to="/grievance">Grievance &amp; legal contact</Link> page.
        </p>
      </LegalSection>

      <LegalSection id="updates" title="Updates to this policy">
        <p>
          We will update this policy when the way {BRAND} handles personal data changes. The date at the top of this page shows
          the latest revision. If a change materially affects account holders, we will tell them on the website or by email.
        </p>
      </LegalSection>
    </LegalDraft>
  );
}
