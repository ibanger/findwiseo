import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

export default function Terms() {
  return (
    <LegalDraft title="Terms and Conditions">
      <p>These terms govern your use of findwiseo, operated by BLACKORIGINX PRIVATE LIMITED.</p>

      <h2>Use of the service</h2>
      <p>You may use findwiseo for lawful personal shopping research. Do not misuse the service, attempt to access accounts that are not yours, or try to disrupt it.</p>

      <h2>Accounts</h2>
      <p>You are responsible for keeping your password safe and for activity under your account.</p>

      <h2>Prices, stock and deals</h2>
      <p>
        Prices, stock levels and coupons come from retailers and networks and can change at any time. Check the price and terms
        on the retailer's site before you buy. <Placeholder>CONFIRM: WHETHER findwiseo IS A PARTY TO ANY PURCHASE — PENDING REVIEW</Placeholder>
      </p>

      <h2>Affiliate links</h2>
      <p>Some links may be affiliate links. See the Affiliate Disclosure page for how this works.</p>

      <h2>Information accuracy</h2>
      <p>
        We show only information from sources we are authorised to use. Where data is missing, we say so rather than fill the gap.
        <Placeholder>DATA SOURCE STATEMENT — PENDING REVIEW</Placeholder>.
      </p>

      <h2>Limitation of liability</h2>
      <p><Placeholder>LIABILITY CLAUSE — PENDING LEGAL REVIEW</Placeholder></p>

      <h2>Governing law and disputes</h2>
      <p><Placeholder>GOVERNING LAW AND JURISDICTION — NOT SUPPLIED</Placeholder></p>

      <h2>Contact</h2>
      <p>Support email: <Placeholder>SUPPORT EMAIL — NOT SUPPLIED</Placeholder></p>
    </LegalDraft>
  );
}
