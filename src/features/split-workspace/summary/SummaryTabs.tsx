import type { SummaryTab } from '@features/split-workspace/summary/summaryView';
import {
  AddReceiptButton,
  ReceiptTab,
  ReceiptTabs,
} from '@features/split-workspace/components/shared/ReceiptTabs';

interface Props {
  tabs: SummaryTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  onRenameReceipt: (id: string, name: string) => void;
  onAddReceipt?: () => void;
  className?: string;
}

export function SummaryTabs({
  tabs,
  activeTab,
  onTabChange,
  onRenameReceipt,
  onAddReceipt,
  className,
}: Props) {
  return (
    <ReceiptTabs
      value={activeTab}
      onValueChange={onTabChange}
      className={className}
      action={
        onAddReceipt && (
          <AddReceiptButton data-testid="summary-add-receipt-btn" onClick={onAddReceipt} />
        )
      }
    >
      {tabs.length > 1 && (
        <ReceiptTab
          value="total"
          label={`All ${tabs.length} receipts`}
          data-testid="summary-tab-total"
        />
      )}
      {tabs.map((tab, index) => (
        <ReceiptTab
          key={tab.id}
          value={tab.id}
          label={tab.name}
          onRename={(name) => onRenameReceipt(tab.id, name)}
          data-testid={`summary-tab-receipt-${index}`}
        />
      ))}
    </ReceiptTabs>
  );
}
