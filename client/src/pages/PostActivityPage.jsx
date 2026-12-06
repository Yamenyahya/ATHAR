import { useState } from 'react';
import { Link } from 'react-router-dom';
import ActivityForm, { EMPTY_ACTIVITY, valuesToBody } from '../components/ActivityForm.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { opportunities } from '../api/endpoints.js';
import usePageTitle from '../hooks/usePageTitle.js';

export default function PostActivityPage() {
  usePageTitle('Post an activity');
  const [created, setCreated] = useState(null);
  const [formKey, setFormKey] = useState(0);

  if (created) {
    return (
      <div className="form-panel mx-auto" role="status">
        <PageHeader title="Your activity is posted" />
        <p><strong>{created.title}</strong> now appears on Discover for volunteers.</p>
        <div className="d-flex flex-wrap gap-2">
          <Link to={`/ngo/activities/${created.id}`} className="btn btn-primary">Manage this activity</Link>
          <Link to={`/opportunities/${created.id}`} className="btn btn-outline-primary">See how volunteers view it</Link>
          <button type="button" className="btn btn-outline-primary" onClick={() => { setCreated(null); setFormKey((k) => k + 1); }}>Post another activity</button>
        </div>
      </div>
    );
  }

  return (
    <div className="form-panel mx-auto">
      <PageHeader title="Post an activity" intro="Tell volunteers when, where and how many people you need." />
      <ActivityForm
        key={formKey}
        mode="create"
        initial={EMPTY_ACTIVITY}
        submitLabel="Post activity"
        busyLabel="Posting..."
        onSubmit={async (values) => { const saved = await opportunities.create(valuesToBody(values)); setCreated(saved.opportunity); }}
      />
    </div>
  );
}
