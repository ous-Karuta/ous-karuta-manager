import { $, sha256, isPin, run, toast } from "../ui.js";
import * as db from "../db.js";
import { state, me, saveAuth } from "../state.js";

export function render() {
  $("#login-name").textContent = me().name;
}

export const actions = {
  "change-pin"(button) {
    run(button, async () => {
      if ((await sha256($("#pin-old").value)) !== me().pinHash) throw new Error("現在のPINが違います");
      const pin = $("#pin-new").value;
      if (!isPin(pin)) throw new Error("新しいPINは4桁の数字にしてください");
      if (pin !== $("#pin-new2").value) throw new Error("確認用のPINが一致しません");
      const hash = await sha256(pin);
      const before = me().pinHash;
      saveAuth(state.meId, hash);
      try { await db.updateMember(state.meId, { pinHash: hash }); }
      catch (e) { saveAuth(state.meId, before); throw e; }
      $("#pin-old").form.reset();
      toast("PINを変更しました");
    });
  },
};
