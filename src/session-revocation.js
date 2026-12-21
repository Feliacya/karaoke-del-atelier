import { DurableObject } from 'cloudflare:workers';

// One private object per signed login. Only logged-out sessions need storage.
export class SessionRevocation extends DurableObject {
  active() {
    return !this.ctx.storage.kv.get('revoked');
  }

  async revoke(exp) {
    await this.ctx.storage.setAlarm(Math.max(Date.now(), exp));
    this.ctx.storage.kv.put('revoked', true);
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
