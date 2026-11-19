import { QUOTAS } from "../../../../src/config";
import { requireCtx, inSpace } from "@/lib/space";
import { bytes } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui";
import { RenameSpace } from "@/components/space/Forms";

export const metadata = { title: "Settings · Spaces" };

export default async function Settings() {
  const c = await requireCtx();
  const [st] = await inSpace(c, (tx) => tx.query("select bytes_used::bigint bytes, (select count(*) from documents where shape<>'guide')::int docs from spaces where id=$1", [c.p.spaceId]));
  const used = Number(st.bytes);
  const pct = Math.min(100, (used / QUOTAS.spaceBytes) * 100);
  return (
    <>
      <Card className="settings-sec" aria-labelledby="s-h">
        <CardHeader title={<span id="s-h">Your space</span>} />
        <div className="card-b">
          <p>You have one space. Keep work and personal things apart with topics inside it.</p>
          <RenameSpace name={c.spaceName} />
        </div>
      </Card>
      <Card className="settings-sec" aria-labelledby="u-h">
        <CardHeader title={<span id="u-h">Storage</span>} />
        <div className="card-b">
          <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Storage used"><span style={{ width: `${Math.max(pct, 1)}%` }} /></div>
          <p className="mut sm">{bytes(used)} of {bytes(QUOTAS.spaceBytes)} used by {st.docs} pages, including every earlier version.</p>
        </div>
      </Card>
    </>
  );
}
