import { Link } from 'react-router-dom';
import LegalDraft, { LegalSection, CompanyIdentity } from '../components/LegalDraft.jsx';
import { BRAND, LEGAL_NAME } from '../lib/company.js';

const SECTIONS = [
  { id: 'who', label: 'Who we are' },
  { id: 'acceptance', label: 'Accepting these terms' },
  { id: 'use', label: 'Using the website' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'responsibilities', label: 'Your responsibilities' },
  { id: 'listings', label: 'Product listings and retailers' },
  { id: 'prices', label: 'Prices and availability' },
  { id: 'affiliate', label: 'Affiliate links and retailer terms' },
  { id: 'assistant', label: 'AI shopping assistant' },
  { id: 'alerts', label: 'Price alerts and emails' },
  { id: 'ip', label: 'Intellectual property' },
  { id: 'liability', label: 'Limitation of liability' },
  { id: 'termination', label: 'Suspension and termination' },
  { id: 'changes', label: 'Changes to these terms' },
  { id: 'law', label: 'Governing law and jurisdiction' },
  { id: 'contact', label: 'Contact' },
];

export default function Terms() {
  return (
    <LegalDraft
      title="Terms & Conditions"
      summary={`The rules for using ${BRAND}, the shopping-intelligence website operated by ${LEGAL_NAME}.`}
      sections={SECTIONS}
    >
      <LegalSection id="who" title="Who we are">
        <p>
          {BRAND} is a brand and website operated by {LEGAL_NAME}, a private limited company incorporated in India
          ("we", "us", "our"). {BRAND} is not a separate company. In these terms, "the website" means {BRAND} and its
          features, and "you" means anyone who uses it.
        </p>
        <CompanyIdentity />
      </LegalSection>

      <LegalSection id="acceptance" title="Accepting these terms">
        <p>
          By using the website you agree to these terms. If you do not agree, please do not use the website. Our{' '}
          <Link to="/privacy">Privacy Policy</Link> and <Link to="/affiliate-disclosure">Affiliate Disclosure</Link> explain how we
          handle personal data and how we earn money, and should be read together with these terms.
        </p>
      </LegalSection>

      <LegalSection id="use" title="Using the website">
        <p>
          {BRAND} helps you research products: you can search and browse a catalogue, compare products, see price history,
          set price alerts, view coupons and deals, and ask an AI shopping assistant. You may use it for your own personal,
          lawful shopping research.
        </p>
        <p>
          {BRAND} does not sell products. We do not take orders or payments, and we do not deliver goods. When you choose an
          offer, you leave {BRAND} and buy directly from the retailer.
        </p>
      </LegalSection>

      <LegalSection id="accounts" title="Accounts">
        <p>
          Some features, such as the wishlist and price alerts, need an account. Please give accurate details, keep your
          password private and tell us if you think someone else has used your account. You are responsible for activity under
          your account. You can download your data or delete your account at any time from your <Link to="/profile">profile</Link>.
        </p>
      </LegalSection>

      <LegalSection id="responsibilities" title="Your responsibilities">
        <p>When you use the website you agree not to:</p>
        <ul>
          <li>break any law, or use the website to help anyone else do so;</li>
          <li>try to access accounts, data or systems that are not yours, or test, probe or bypass our security;</li>
          <li>copy the catalogue or prices in bulk, scrape the website, or use automated tools that place an unreasonable load on it;</li>
          <li>interfere with the website, or with other people's use of it;</li>
          <li>send us content that is unlawful, misleading, or that infringes someone else's rights;</li>
          <li>impersonate anyone, or misrepresent your connection with any person or business.</li>
        </ul>
      </LegalSection>

      <LegalSection id="listings" title="Product listings and retailers">
        <p>
          Product details, images, offers and coupons come from retailers and affiliate networks that we are authorised to use.
          We do not make or sell the products listed, and we are not the retailer. The retailer is responsible for its products,
          its listing, the sale, delivery, returns, refunds and warranty. Questions or complaints about an order should go to the
          retailer you bought from.
        </p>
        <p>
          We try to keep listings accurate, but we rely on the information retailers and networks give us. A listing on {BRAND}{' '}
          is not an endorsement of a product or a retailer.
        </p>
      </LegalSection>

      <LegalSection id="prices" title="Prices and availability">
        <p>
          Every price is shown with the time it was last checked. Prices, stock and offers can change at any time after that, and
          a price that has not been refreshed recently is hidden rather than shown. The price, stock and terms on the retailer's
          website at the moment you buy are the ones that apply. Please check them there before you buy.
        </p>
        <p>
          Amounts marked "est." are estimates in another currency, converted with European Central Bank reference rates that are
          published for information only. They are not prices or offers.
        </p>
        <p>
          A coupon or deal is shown only while its source reports it as active. A retailer may still refuse or end it, and we
          cannot guarantee that it will work.
        </p>
      </LegalSection>

      <LegalSection id="affiliate" title="Affiliate links and retailer terms">
        <p>
          Some links to retailers are affiliate links. If you buy after following one, we may earn a commission. See the{' '}
          <Link to="/affiliate-disclosure">Affiliate Disclosure</Link> for details.
        </p>
        <p>
          Retailer and affiliate-network websites are run by other companies. Their own terms and privacy policies apply when
          you use them, and we are not responsible for their content or practices.
        </p>
      </LegalSection>

      <LegalSection id="assistant" title="AI shopping assistant">
        <p>
          The assistant writes its answers using only {BRAND} catalogue data, and the products, prices and specifications it
          mentions are checked against that data before they are shown. Answers can still be incomplete or wrong. They are
          general information, not professional advice. Please do not include personal information in your questions. The{' '}
          <Link to="/privacy">Privacy Policy</Link> explains how questions are processed.
        </p>
      </LegalSection>

      <LegalSection id="alerts" title="Price alerts and emails">
        <p>
          Price alerts are a convenience. We cannot promise that an alert will be sent for every price change, or sent in time.
          You can stop price alert emails with the link in any alert email or in your profile.
        </p>
      </LegalSection>

      <LegalSection id="ip" title="Intellectual property">
        <p>
          The {BRAND} name, logo, website design, text and software belong to {LEGAL_NAME} or its licensors. Product names,
          images and trade marks belong to their owners and are shown to identify the products. You may not copy, republish or
          reuse our content except as allowed by law, or for your own personal, non-commercial use of the website.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="Limitation of liability">
        <p>
          We provide the website as a research tool, on an "as is" and "as available" basis. To the extent the law allows, we
          are not responsible for:
        </p>
        <ul>
          <li>products, sales, deliveries, returns, refunds or warranties, which are the retailer's responsibility;</li>
          <li>differences between information on {BRAND} and the retailer's own website;</li>
          <li>decisions you make based on the website, including the assistant's answers;</li>
          <li>the content and practices of retailer and other third-party websites;</li>
          <li>interruptions, errors or the website being unavailable;</li>
          <li>indirect or consequential loss, such as loss of profit or opportunity.</li>
        </ul>
        <p>
          Nothing in these terms limits any liability that cannot be limited under Indian law, or any rights you have as a
          consumer that cannot be waived.
        </p>
      </LegalSection>

      <LegalSection id="termination" title="Suspension and termination">
        <p>
          We may suspend or close an account, or block access to the website, if we reasonably believe these terms have been
          broken, if the law requires it, or to protect users, retailers or the website. Where it is appropriate and lawful, we
          will tell you why. You can stop using the website and delete your account at any time.
        </p>
        <p>We may change, pause or end any feature of the website.</p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to these terms">
        <p>
          We may update these terms. The date at the top of this page shows when they last changed. If a change materially
          affects account holders, we will tell them on the website or by email before it takes effect. Continuing to use the
          website after a change means you accept the updated terms.
        </p>
      </LegalSection>

      <LegalSection id="law" title="Governing law and jurisdiction">
        <p>
          These terms are governed by the laws of India. Subject to any rights you have under consumer protection law to bring
          a complaint in another forum, disputes relating to these terms or the website are subject to the jurisdiction of the
          competent courts in India.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          For questions about these terms, use the <Link to="/contact">contact form</Link>. For complaints, privacy requests or
          legal notices, see <Link to="/grievance">Grievance &amp; legal contact</Link>.
        </p>
      </LegalSection>
    </LegalDraft>
  );
}
