import { lazy, Suspense } from 'react';
import { groupsEnabled } from '@features/group-ledger/config';
import { ReceiptSplitterPage } from '@pages/ReceiptSplitterPage';

// Loaded only when groups are on, so a build without them runs none of their code.
const GroupsApp = lazy(() => import('./GroupsApp'));

function App() {
  if (!groupsEnabled()) return <ReceiptSplitterPage />;
  return (
    <Suspense fallback={null}>
      <GroupsApp />
    </Suspense>
  );
}

export default App;
