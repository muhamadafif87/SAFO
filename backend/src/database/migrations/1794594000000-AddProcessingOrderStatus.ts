import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Menambahkan status 'processing' ke enum order.
 * Catatan: database memakai enum "public"."order_status" (dipakai oleh
 * orders.status, order_status_logs.from_status & to_status) — bukan "orders_status_enum".
 */
export class AddProcessingOrderStatus1794594000000
  implements MigrationInterface
{
  name = 'AddProcessingOrderStatus1794594000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'processing'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Postgres tidak bisa menghapus nilai enum: buat ulang tipe tanpa 'processing'.
    await queryRunner.query(
      `UPDATE "orders" SET "status" = 'paid' WHERE "status" = 'processing'`,
    );
    await queryRunner.query(
      `UPDATE "order_status_logs" SET "from_status" = 'paid' WHERE "from_status" = 'processing'`,
    );
    await queryRunner.query(
      `UPDATE "order_status_logs" SET "to_status" = 'paid' WHERE "to_status" = 'processing'`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."order_status" RENAME TO "order_status_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."order_status" AS ENUM('pending_payment', 'paid', 'ready', 'ready_for_pickup', 'completed', 'cancelled', 'expired', 'accepted')`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "status" TYPE "public"."order_status" USING "status"::text::"public"."order_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_status_logs" ALTER COLUMN "from_status" TYPE "public"."order_status" USING "from_status"::text::"public"."order_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_status_logs" ALTER COLUMN "to_status" TYPE "public"."order_status" USING "to_status"::text::"public"."order_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending_payment'`,
    );
    await queryRunner.query(`DROP TYPE "public"."order_status_old"`);
  }
}
