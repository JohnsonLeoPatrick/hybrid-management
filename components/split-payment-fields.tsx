type Props = {
 cash?: string;
 online?: string;
 onCashChange?: (value: string) => void;
 onOnlineChange?: (value: string) => void;
};

export function SplitPaymentFields({ cash, online, onCashChange, onOnlineChange }: Props) {
 return <>
  <label className="field">Cash amount (RM)<input name="cashAmount" type="number" min="0.01" step="0.01" value={cash} onChange={onCashChange && (event => onCashChange(event.target.value))} required/></label>
  <label className="field">Online amount (RM)<input name="onlineAmount" type="number" min="0.01" step="0.01" value={online} onChange={onOnlineChange && (event => onOnlineChange(event.target.value))} required/></label>
 </>;
}
