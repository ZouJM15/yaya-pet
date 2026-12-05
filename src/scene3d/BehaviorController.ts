import type { BehaviorState3D } from '../types';

/** Timers use elapsed seconds so preview rendering and generated input never count as activity. */
export class BehaviorController {
  public state: BehaviorState3D = 'idle';
  public preview = false;
  public privacy = false;
  public held = false;
  public edgeDocked = false;
  public shakeEnergy = 0;
  public stunned = false;
  private idleSeconds = 0;
  private remaining = 0;
  private songConsidered = false;
  private caws: number[] = [];
  private time = 0;
  private songDuration = 3.5;

  constructor(private readonly random: () => number = Math.random) {}

  public showPreview(state: BehaviorState3D): void {
    this.preview = true;
    this.held = false;
    this.state = state;
  }

  public resume(): void {
    this.preview = false;
    this.held = false;
    this.stunned = false;
    this.shakeEnergy = 0;
    this.caws = [];
    this.state = 'idle';
    this.remaining = 0;
    this.resetIdle();
  }

  private resetIdle(): void {
    this.idleSeconds = 0;
    this.songConsidered = false;
  }

  private enter(state: BehaviorState3D, seconds = 0): void {
    this.state = state;
    this.remaining = seconds;
  }

  public setSongDuration(seconds: number): void {
    if (Number.isFinite(seconds) && seconds > 0 && seconds <= 5) this.songDuration = seconds;
  }

  public setEdgeDocked(docked: boolean): void {
    if (this.edgeDocked === docked) return;
    this.edgeDocked = docked;
    if (docked) {
      this.preview = false;
      this.held = false;
      this.stunned = false;
      this.shakeEnergy = 0;
      this.caws = [];
      this.enter('idle');
      this.resetIdle();
    } else {
      this.resume();
    }
  }

  public work(): void {
    if (this.preview) return;
    this.resetIdle();
    if (this.privacy || this.held || this.state === 'dizzy' || this.state === 'sing') return;
    if (this.state === 'sleep') this.enter('waking', 1.2);
    else if (this.state !== 'waking' && this.state !== 'angry') this.enter('work', 0.7);
  }

  public touch(): void {
    if (this.preview || this.privacy || this.held || this.state === 'sing') return;
    this.resetIdle();
    this.caws = [];
    this.stunned = false;
    this.enter('happy', 1.2);
  }

  public sing(): void {
    if (this.preview || this.edgeDocked || this.privacy || this.held || this.state === 'dizzy' || this.state === 'sing') return;
    this.resetIdle();
    this.songConsidered = true;
    this.enter('sing', this.songDuration);
  }

  public anger(): void {
    if (!this.preview && !this.privacy && !this.held && this.state !== 'waking' && this.state !== 'sing') this.enter('angry', 8);
  }

  public caw(): void {
    if (this.preview || this.edgeDocked || this.privacy || this.held || this.state === 'sing') return;
    this.work();
    this.caws = this.caws.filter(t => this.time - t <= 4);
    this.caws.push(this.time);
    if (this.caws.length >= 4) {
      this.anger();
      this.caws = [];
    }
  }

  public grab(): boolean {
    if (this.preview || this.edgeDocked || this.privacy || this.state === 'dizzy' || this.state === 'sing') return false;
    this.resetIdle();
    this.held = true;
    this.stunned = false;
    this.shakeEnergy = 0;
    this.enter('grabbed');
    return true;
  }

  public shake(amount: number): void {
    if (!this.held || this.stunned) return;
    this.shakeEnergy = Math.min(1, this.shakeEnergy + amount);
    this.stunned = this.shakeEnergy >= 1;
    if (this.stunned) this.enter('dizzy');
  }

  public release(): void {
    if (!this.held) return;
    this.held = false;
    this.resetIdle();
    // The first half second covers the landing before the 3.5 second recovery.
    this.enter(this.stunned ? 'dizzy' : 'idle', this.stunned ? 4 : 0);
  }

  public setPrivacy(enabled: boolean): void {
    if (enabled) {
      this.release();
      if (this.state === 'sing' || this.state === 'waking') this.enter('idle');
    }
    this.privacy = enabled;
  }

  public update(dt: number): void {
    this.time += dt;
    if (this.preview) return;
    this.idleSeconds += dt;
    if (this.held) {
      this.shakeEnergy = Math.max(0, this.shakeEnergy - dt * 0.15);
      return;
    }
    if (this.remaining > 0) {
      this.remaining = Math.max(0, this.remaining - dt);
      if (this.remaining === 0) {
        if (this.state === 'dizzy') {
          this.stunned = false;
          this.enter('angry', 8);
        } else if (this.state === 'waking') {
          this.enter('angry', 8);
        } else this.enter('idle');
      }
    }
    if (this.state !== 'idle' || this.privacy || this.edgeDocked) return;
    if (this.idleSeconds >= 30) this.enter('sleep');
    else if (this.idleSeconds >= 15 && !this.songConsidered) {
      this.songConsidered = true;
      if (this.random() < 0.55) this.enter('sing', this.songDuration);
    }
  }
}
