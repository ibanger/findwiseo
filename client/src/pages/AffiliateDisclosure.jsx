import { Link } from 'react-router-dom';
import LegalDraft, { LegalSection } from '../components/LegalDraft.jsx';
import { BRAND, LEGAL_NAME } from '../lib/company.js';

// Describes how affiliate links work in the software today. Keep it in step with the code.
const SECTIONS = [
  { id: 'short', label: 'In short' },
  { id: 'how', label: 'How affiliate links work' },
  { id: 'labels', label: 'How we label them' },
  { id: 'ranking', label: 'Commission and rankings' },
  { id: 'prices', label: 'Prices and availability' },
  { id: 'networks', label: 'Networks and retailers' },
  { id: 'questions', label: 'Questions' },
];

export default function AffiliateDisclosure() {
  return (
    <LegalDraft
      title="Affiliate Disclosure"
      summary={`How ${BRAND} earns money, and what that does and does not change for you.`}
      sections={SECTIONS}
    >
      <LegalSection id="short" title="In short">
        <ul>
          <li>{BRAND} may use affiliate links to retailers.</li>
          <li>If you buy through one, {LEGAL_NAME} may earn a commission from the retailer or the affiliate network.</li>
          <li>An affiliate relationship does not mean an offer is the lowest price available.</li>
          <li>Retailer prices and availability can change at any time.</li>
        </ul>
      </LegalSection>

      <LegalSection id="how" title="How affiliate links work">
        <p>
          When you open an offer, {BRAND} may send you to the retailer through a tracked link from an affiliate network. If you
          then buy something, the retailer or the network may pay {LEGAL_NAME} a commission. You pay the retailer directly, and
          we do not add any charge. Whether the retailer's price is affected is set by the retailer, not by us.
        </p>
        <p>
          A tracked link is used only when the network reports an active programme with that retailer. Otherwise the link goes
          straight to the retailer, and we earn nothing from it.
        </p>
      </LegalSection>

      <LegalSection id="labels" title="How we label them">
        <p>
          Coupons and deals on the <Link to="/deals">Deals</Link> page that come from an affiliate network are marked
          "Affiliate link". Product pages show a notice beside the retailer offers saying that some of those links are affiliate
          links, with a link to this page. Affiliate links on the Deals page are also marked for search engines as sponsored.
        </p>
      </LegalSection>

      <LegalSection id="ranking" title="Commission and rankings">
        <p>
          Search results are ordered by relevance, price or name, as you choose. Comparisons and the AI assistant use catalogue
          data: prices, stock and stored specifications. Commission is not used to order results or to choose recommendations,
          and an affiliate relationship does not affect whether an offer is shown.
        </p>
      </LegalSection>

      <LegalSection id="prices" title="Prices and availability">
        <p>
          Every price is shown with the time it was last checked, and may have changed since. The lowest price shown on {BRAND}{' '}
          is the lowest among the offers we have, not necessarily the lowest anywhere. Check the price and terms on the retailer's
          website before you buy.
        </p>
      </LegalSection>

      <LegalSection id="networks" title="Networks and retailers">
        <p>
          {BRAND} currently works with Cuelinks, an affiliate network based in India. Through it, many retailers can pay
          commission on sales that start from {BRAND}. We will update this page if we add other networks or direct retailer
          programmes.
        </p>
      </LegalSection>

      <LegalSection id="questions" title="Questions">
        <p>
          If you have a question about how we earn money, use the <Link to="/contact">contact form</Link>. See also our{' '}
          <Link to="/terms">Terms &amp; Conditions</Link>.
        </p>
      </LegalSection>
    </LegalDraft>
  );
}
