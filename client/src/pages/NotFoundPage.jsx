import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader.jsx';
import usePageTitle from '../hooks/usePageTitle.js';

export default function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <>
      <PageHeader title="We could not find that page" intro="The address may be mistyped, or the page has moved." />
      <Link to="/" className="btn btn-primary">Go to Discover</Link>
    </>
  );
}
