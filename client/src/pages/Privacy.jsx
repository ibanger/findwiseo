import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

export default function Privacy() {
  return (
    <LegalDraft title="Privacy Policy">
      <p>This policy describes how BLACKORIGINX PRIVATE LIMITED, which operates findwiseo, handles personal information.</p>

      <h2>Who we are</h2>
      <p>
        Operator: BLACKORIGINX PRIVATE LIMITED. Registered address: <Placeholder>REGISTERED ADDRESS — NOT SUPPLIED</Placeholder>.
        Company registration details: <Placeholder>CIN / REGISTRATION DETAILS — NOT SUPPLIED</Placeholder>.
        Privacy contact: <Placeholder>SUPPORT EMAIL — NOT SUPPLIED</Placeholder>.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details you give us: display name, email address and a password stored only as a bcrypt hash.</li>
        <li>Preferences you choose: currency, country and whether you want email notifications.</li>
        <li>Wishlist items and price alerts you create.</li>
        <li>Messages you send through the contact form.</li>
        <li>Outbound click records for affiliate reporting. The IP address is stored only as a one-way hash.</li>
      </ul>

      <h2>How we use it</h2>
      <p>To run your account, send the alerts and notifications you ask for, answer messages you send, and keep the service secure.</p>

      <h2>Cookies</h2>
      <p>
        We use a session cookie to keep you logged in and a security cookie to protect forms against cross-site request forgery.
        <Placeholder>CONFIRM: ANY ANALYTICS OR ADVERTISING COOKIES — NOT SUPPLIED</Placeholder>
      </p>

      <h2>Sharing</h2>
      <p>
        Affiliate links may send you to a retailer or affiliate network, which has its own privacy policy.
        <Placeholder>LIST OF PROCESSORS AND THIRD PARTIES — NOT SUPPLIED</Placeholder>
      </p>

      <h2>Retention and security</h2>
      <p>
        <Placeholder>RETENTION PERIODS — NOT SUPPLIED</Placeholder>. Passwords are stored as bcrypt hashes. Sessions use
        httpOnly cookies, and state-changing requests require a CSRF token.
      </p>

      <h2>Your rights</h2>
      <p>
        You can change your profile and preferences, and delete your alerts and wishlist items, from your account.
        <Placeholder>DATA DELETION REQUEST PROCESS — NOT YET BUILT</Placeholder>.
      </p>

      <h2>Changes</h2>
      <p><Placeholder>EFFECTIVE DATE — NOT SUPPLIED</Placeholder></p>
    </LegalDraft>
  );
}
