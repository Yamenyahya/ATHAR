import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader.jsx';
import usePageTitle from '../hooks/usePageTitle.js';

export default function AboutPage() {
  usePageTitle('About');
  return (
    <>
      <PageHeader title="Why ATHAR exists" intro="In Egypt, volunteering opportunities are spread across social media pages, WhatsApp groups and personal networks. People who want to help cannot always find a suitable activity, and NGOs cannot always reach the right people in time." />
      <section aria-labelledby="evidence-heading" className="mb-5">
        <h2 id="evidence-heading" className="h4">What we heard in customer discovery</h2>
        <div className="row g-4 mt-1">
          <div className="col-md-4"><h3 className="h6">Volunteers</h3><p>All six volunteers we interviewed found activities through informal channels. Timing, location, transport and trust decided whether they took part.</p></div>
          <div className="col-md-4"><h3 className="h6">NGOs</h3><p>One NGO aimed to pack 10,000 meals but packed 7,500, partly because volunteers did not arrive in time. Briefing and allocation mattered as much as recruitment.</p></div>
          <div className="col-md-4"><h3 className="h6">Corporate CSR teams</h3><p>CSR teams want credible NGOs, measurable impact and easy employee participation. Whether they would pay for ATHAR is still untested.</p></div>
        </div>
      </section>
      <section aria-labelledby="engine-heading" className="mb-5">
        <h2 id="engine-heading" className="h4">The Smart Fill engine</h2>
        <ol className="how-list">
          <li><strong>Match score.</strong> Recommendations rank activities by your skills, free hours, city, interests, how urgent the need is and whether the NGO is verified, and tell you why.</li>
          <li><strong>Conflict-free booking.</strong> You can never be confirmed for two activities at the same time, and an activity can never be overbooked, even when many people join at once.</li>
          <li><strong>Attendance-aware sign-ups.</strong> ATHAR learns how likely each volunteer is to turn up and, when an NGO turns Smart Fill on, accepts a few extra sign-ups so the activity is still fully staffed.</li>
          <li><strong>Automatic waitlist.</strong> If someone cancels, the next person is promoted and every decision is recorded so you can see why.</li>
        </ol>
      </section>
      <section aria-labelledby="assistant-heading" className="mb-5">
        <h2 id="assistant-heading" className="h4">The ATHAR assistant</h2>
        <p>The <strong>Ask Athar</strong> button opens a built-in assistant on every page. Write the way you would to a friend, in English or Egyptian Arabic: "teaching in Giza on Saturday morning", "anything online this week", "سجلني في التاني".</p>
        <ul className="how-list">
          <li><strong>Volunteers</strong> get activities ranked with the same match score, can sign up or cancel, ask why they were waitlisted, and save what they say to their profile.</li>
          <li><strong>Organisations</strong> can ask how their activities are doing and which ones need more people.</li>
          <li><strong>It always asks first.</strong> Nothing is booked, cancelled or saved until you say yes, and it only ever acts on your own account.</li>
        </ul>
        <p className="mb-0">It runs inside ATHAR itself (no outside AI service), so it is free, fast and does not send your messages anywhere else.</p>
      </section>
      <section aria-labelledby="mock-heading" className="note-box">
        <h2 id="mock-heading" className="h5">About the data</h2>
        <p className="mb-2">ATHAR is a student prototype. Organisations, activities and volunteers in the demo are invented.</p>
        <Link to="/" className="btn btn-primary btn-sm">Back to Discover</Link>
      </section>
    </>
  );
}
