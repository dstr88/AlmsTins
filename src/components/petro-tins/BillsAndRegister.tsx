import { cardPaymentRows } from '@/lib/petro-tins/checkin';
import { monthOf } from '@/lib/petro-tins/months';
import { registerTins } from '@/lib/petro-tins/register';
import MonthlyCheckin from './MonthlyCheckin';
import RegisterTile from './RegisterTile';
import { useTins } from './tinsStore';
import './BillsAndRegister.css';

/** The row under the banner: this month's bills, and beside them the register they are paid from. */
export default function BillsAndRegister() {
  const { tins } = useTins();
  const registers = registerTins(tins);
  if (!registers.length && !cardPaymentRows(tins, monthOf()).length) return null;

  return (
    <div className="pt-pair">
      <MonthlyCheckin tins={tins} />
      {registers.length > 0 && <RegisterTile registers={registers} />}
    </div>
  );
}
