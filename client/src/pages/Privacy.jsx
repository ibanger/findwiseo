import { Link } from 'react-router-dom';
import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

// Draft. The factual statements describe what the software does; items in [brackets] are decisions or details only
// the operator and its counsel can supply. Must be reviewed before launch.
export default function Privacy() {
  return (
    <LegalDraft title="Privacy Policy">
      <p>This policy describes how BLACKORIGINX PRIVATE LIMITED, which operates findwiseo, handles personal information.</p>

      <h2>Who we are</h2>
      <p>
        Operator: BLACKORIGINX PRIVATE LIMITED. Registered address: <Placeholder>REGISTERED ADDRESS — NOT SUPPLIED</Placeholder>.
        Company registration details: <Placeholder>CIN / REGISTRATION DETAILS — NOT SUPPLIED</Placeholder>.
        Privacy contact and grievance officer: <Placeholder>NAME AND SUPPORT EMAIL — NOT SUPPLIED</Placeholder>.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account:</strong> display name, email address, whether you have confirmed it, and your password stored only as a bcrypt hash.</li>
        <li><strong>Preferences:</strong> shopping country, the currency for price estimates, and whether you want price alert emails.</li>
        <li><strong>Your activity:</strong> wishlist items and price alerts you create.</li>
        <li><strong>Offer clicks:</strong> when you open a retailer offer, we record the time, the offer, your account if you are logged in, your browser type, and a keyed one-way hash of your IP address (the address itself is not stored).</li>
        <li><strong>Messages:</strong> what you send through the contact form, including your name and email address.</li>
        <li><strong>Assistant questions:</strong> the text of questions you ask the AI shopping assistant. We do not store questions or answers; we keep only daily counts of assistant requests.</li>
        <li><strong>Emails we send you:</strong> a record of each email (type, subject, status and time).</li>
      </ul>

      <h2>How we use it</h2>
      <p>To run your account, send the emails you ask for (address confirmation, password reset, price alerts), answer your messages, report affiliate clicks and sales, prevent abuse, and keep the service secure.</p>

      <h2>Service providers and other recipients</h2>
      <ul>
        <li><strong>Google (Gemini API):</strong> your assistant question, earlier turns of that conversation, and findwiseo product data are sent to Google to write the answer. <Placeholder>CONFIRM: FREE OR PAID GEMINI TIER</Placeholder>. On Google's free tier, Google may use this content to improve its products and human reviewers may read it. Do not include personal information in questions.</li>
        <li><strong>Cuelinks (affiliate network):</strong> when you open an offer, the retailer address and a click reference (not your name or email) are sent to Cuelinks to create a tracked link. Cuelinks and the retailer then receive your visit and apply their own privacy policies.</li>
        <li><strong>Email delivery provider:</strong> <Placeholder>EMAIL PROVIDER NAME AND COUNTRY — NOT YET CHOSEN</Placeholder> receives your email address and the content of emails we send you.</li>
        <li><strong>Hosting:</strong> <Placeholder>HOSTING PROVIDER AND DATA LOCATION — NOT YET CHOSEN</Placeholder>.</li>
      </ul>
      <p>We do not sell personal information. <Placeholder>CONFIRM: CROSS-BORDER TRANSFERS AND SAFEGUARDS</Placeholder></p>

      <h2>Cookies and browser storage</h2>
      <ul>
        <li><code>fw_session</code>: keeps you logged in (httpOnly, expires with your session).</li>
        <li><code>fw_csrf</code>: protects forms against cross-site request forgery.</li>
        <li>Browser storage (localStorage) remembers your comparison list and shopping country on this device. It never leaves your browser.</li>
      </ul>
      <p>We use no advertising or analytics cookies. <Placeholder>CONFIRM IF THIS CHANGES</Placeholder></p>

      <h2>Retention</h2>
      <p>
        Account data is kept until you delete your account. <Placeholder>RETENTION PERIODS FOR CLICK RECORDS, CONTACT MESSAGES AND EMAIL LOGS — NOT SUPPLIED</Placeholder>.
        One-time links expire after 24 hours (email confirmation) or 1 hour (password reset).
      </p>

      <h2>Your rights and choices</h2>
      <ul>
        <li>Change your profile and preferences, and delete wishlist items and alerts, in your account.</li>
        <li>Download all data linked to your account from <Link to="/profile">your profile</Link> (JSON file).</li>
        <li>Delete your account from your profile. This removes your account, wishlist, alerts, preferences and emails to you, and signs you out everywhere. Click records are kept without any link to you.</li>
        <li>Stop price alert emails with the link in any alert email, or in your profile.</li>
      </ul>
      <p><Placeholder>RIGHTS UNDER APPLICABLE LAW (INDIA DPDP ACT 2023; GDPR/UK GDPR AND CCPA IF SERVING THOSE REGIONS) AND HOW TO COMPLAIN — PENDING LEGAL REVIEW</Placeholder></p>

      <h2>Security</h2>
      <p>Passwords are stored as bcrypt hashes. Sessions use httpOnly, SameSite=Strict cookies and are invalidated on password reset. State-changing requests require a CSRF token, requests are rate-limited, and one-time tokens are stored only as hashes.</p>

      <h2>Children</h2>
      <p><Placeholder>MINIMUM AGE AND PARENTAL CONSENT POSITION — PENDING LEGAL REVIEW</Placeholder></p>

      <h2>Changes</h2>
      <p><Placeholder>EFFECTIVE DATE — NOT SUPPLIED</Placeholder></p>
    </LegalDraft>
  );
}
