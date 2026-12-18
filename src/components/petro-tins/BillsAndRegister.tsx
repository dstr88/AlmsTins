import { cardPaymentRows } from '@/lib/petro-tins/checkin';
import { monthOf } from '@/lib/petro-tins/months';
import { registerTins } from '@/lib/petro-tins/register';
import MonthlyCheckin from './MonthlyCheckin';
import RegisterTile from './RegisterTile';
import SharedSheets from './SharedSheets';
import { useSheets } from './sheetsStore';
import { useTins } from './tinsStore';
import './BillsAndRegister.css';

/**
 * The row under the banner: this month's bills, and beside them the register they are paid from with
 * the shared sheets under it. On a phone: bills, register, sheets.
 */
export default function BillsAndRegister() {
  const { tins } = useTins();
  const { sheets } = useSheets();
  const registers = registerTins(tins);
  const bills = registers.length > 0 || cardPaymentRows(tins, monthOf()).length > 0;
  if (!bills && !sheets.length) return null;

  return (
    <div className="pt-pair">
      {bills && <MonthlyCheckin tins={tins} />}
      <div className="pt-pair__side">
        {registers.length > 0 && <RegisterTile registers={registers} />}
        <SharedSheets tins={tins} />
      </div>
    </div>
  );
}
