import LegalDraft, { Placeholder } from '../components/LegalDraft.jsx';

// Draft. The factual statements describe how the software works; must be reviewed for the affiliate-marketing and
// consumer-protection rules of each market served before launch.
export default function AffiliateDisclosure() {
  return (
    <LegalDraft title="Affiliate Disclosure">
      <p>Some links on findwiseo are affiliate links. This page explains what that means.</p>

      <h2>How it works</h2>
      <p>
        When you open an offer, findwiseo may send you through a tracked link from an affiliate network. If you then buy from the
        retailer, BLACKORIGINX PRIVATE LIMITED may receive a commission from the retailer or the network.
        <Placeholder>CONFIRM: EFFECT, IF ANY, ON THE PRICE YOU PAY</Placeholder>
      </p>
      <p>Coupons and deals on the Deals page that come from an affiliate network are marked "Affiliate link".</p>

      <h2>Ranking and commission</h2>
      <p>
        Search results are ordered by relevance, price or name, as you choose. Comparisons and the AI assistant use catalogue data
        (prices, stock and stored specifications). Commission is not used in any ordering or recommendation.
        <Placeholder>CONFIRM THIS POLICY BEFORE LAUNCH</Placeholder>
      </p>

      <h2>Networks</h2>
      <p>
        Affiliate network: Cuelinks (India). A tracked link is used only when Cuelinks reports an active programme with the retailer;
        otherwise the link goes straight to the retailer. <Placeholder>OTHER NETWORKS OR DIRECT RETAILER PROGRAMMES — NOT SUPPLIED</Placeholder>
      </p>

      <h2>Review</h2>
      <p>This disclosure is a draft. It must be reviewed for compliance with the advertising and affiliate rules of every market findwiseo serves before launch.</p>
    </LegalDraft>
  );
}
