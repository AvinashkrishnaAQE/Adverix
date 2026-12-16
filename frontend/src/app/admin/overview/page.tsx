import { redirect } from 'next/navigation';

/** The workspace overview now lives on Home; old links and bookmarks land there. */
export default function WorkspaceOverviewPage() {
  redirect('/home');
}
