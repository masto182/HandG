import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261129000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "vip_score" add column if not exists "min_tier" text null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "vip_score" drop column if exists "min_tier";`)
  }
}
