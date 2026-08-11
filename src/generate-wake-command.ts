import { loadEnvFile, loadSchedule, loadWakeConfig, parseTimeOfDay } from './config.js';
import type { ScheduleConfig, WakeConfig } from './types.js';

/** pmset's weekday letters, indexed the same way as JS getDay(): 0 = Sunday. */
const PMSET_DAY_LETTERS = ['U', 'M', 'T', 'W', 'R', 'F', 'S'] as const;

function subtractMinutes(time: string, key: string, minutes: number): string {
  const { hour, minute } = parseTimeOfDay(key, time);
  const total = (hour * 60 + minute - minutes + 1440) % 1440;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

function pmsetDays(workDays: readonly number[]): string {
  return workDays.map((day) => PMSET_DAY_LETTERS[day]).join('');
}

export function buildWakeCommand(schedule: ScheduleConfig, wake: WakeConfig): string | null {
  if (!wake.enabled) return null;

  const wakeTime = subtractMinutes(schedule.clockInTime, 'CLOCK_IN_TIME', wake.leadMinutes);
  return `pmset repeat wakeorpoweron ${pmsetDays(schedule.workDays)} ${wakeTime}:00`;
}

function main(): void {
  loadEnvFile();
  const command = buildWakeCommand(loadSchedule(), loadWakeConfig());

  if (!command) {
    process.stderr.write('Scheduled wake disabled (WAKE_LEAD_MINUTES is not set to a positive number).\n');
    return;
  }
  process.stdout.write(`${command}\n`);
}

// Only run when executed directly, so install.sh can import the builder in tests.
if (process.argv[1]?.endsWith('generate-wake-command.ts')) {
  main();
}
