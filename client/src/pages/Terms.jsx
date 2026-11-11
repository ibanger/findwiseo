import { Link } from 'react-router-dom';
import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

// Draft. Must be reviewed by counsel before launch.
export default function Terms() {
  return (
    <LegalDraft title="Terms and Conditions">
      <p>These terms govern your use of findwiseo, operated by BLACKORIGINX PRIVATE LIMITED.</p>

      <h2>Use of the service</h2>
      <p>You may use findwiseo for lawful personal shopping research. Do not misuse the service, attempt to access accounts that are not yours, scrape it, or try to disrupt it.</p>

      <h2>Accounts</h2>
      <p>You are responsible for keeping your password safe and for activity under your account. You can delete your account at any time from your profile.</p>

      <h2>Prices, stock and deals</h2>
      <p>
        Prices, stock and offers come from retailers and affiliate networks we are authorised to use, and are shown with the time
        they were last checked. They can change at any time, and a price that has not been refreshed recently is hidden. Always check
        the price and terms on the retailer's site before you buy. Purchases are made with the retailer, not with findwiseo.
        <Placeholder>CONFIRM: PURCHASE RELATIONSHIP WORDING — PENDING REVIEW</Placeholder>
      </p>

      <h2>Price estimates in other currencies</h2>
      <p>Amounts marked "est." are estimates converted with European Central Bank reference rates, which are published for information only. They are not prices or offers.</p>

      <h2>AI shopping assistant</h2>
      <p>
        The assistant writes answers using only findwiseo catalogue data, and its answers are checked against that data before they are
        shown. Answers can still be incomplete or wrong. They are not professional advice. Do not include personal information in
        questions. See the <Link to="/privacy">Privacy Policy</Link> for how questions are processed.
      </p>

      <h2>Price alerts and emails</h2>
      <p>Price alerts are a convenience. We do not guarantee that an alert is sent, or sent in time, for every price change.</p>

      <h2>Affiliate links</h2>
      <p>Some links are affiliate links. See the <Link to="/affiliate-disclosure">Affiliate Disclosure</Link>.</p>

      <h2>Limitation of liability</h2>
      <p><Placeholder>LIABILITY CLAUSE — PENDING LEGAL REVIEW</Placeholder></p>

      <h2>Governing law and disputes</h2>
      <p><Placeholder>GOVERNING LAW AND JURISDICTION — NOT SUPPLIED</Placeholder></p>

      <h2>Contact</h2>
      <p>Support email: <Placeholder>SUPPORT EMAIL — NOT SUPPLIED</Placeholder></p>
    </LegalDraft>
  );
}
