import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

export default function AffiliateDisclosure() {
  return (
    <LegalDraft title="Affiliate Disclosure">
      <p>Some links on findwiseo may be affiliate links. This page explains what that means.</p>

      <h2>How it works</h2>
      <p>
        When you click an offer and buy from the retailer, BLACKORIGINX PRIVATE LIMITED may receive a commission from that
        retailer or from an affiliate network. <Placeholder>CONFIRM: EFFECT, IF ANY, ON PRICE SHOWN TO THE USER</Placeholder>
      </p>

      <h2>Ranking and commission</h2>
      <p><Placeholder>CONFIRM: WHETHER COMMISSION INFLUENCES ORDER OF RESULTS — PENDING REVIEW</Placeholder></p>

      <h2>Current status</h2>
      <p>
        <Placeholder>AFFILIATE LINK PROGRAMME STATUS — NOT YET CONFIRMED</Placeholder>. Until an affiliate integration is approved and
        live, offer links go directly to the retailer without any affiliate tracking.
      </p>

      <h2>Networks and retailers</h2>
      <p><Placeholder>LIST OF AFFILIATE NETWORKS AND RETAILER PROGRAMMES — NOT SUPPLIED</Placeholder></p>

      <h2>Review</h2>
      <p>This disclosure is a draft and must be reviewed for compliance with the rules that apply to affiliate marketing in India before launch.</p>
    </LegalDraft>
  );
}
