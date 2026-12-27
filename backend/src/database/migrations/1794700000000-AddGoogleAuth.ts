import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Google OAuth support — additive & non-destructive.
 *
 * 1. users.password_hash menjadi NULLABLE (akun yang dibuat via Google tidak punya password).
 *    Baris yang sudah ada tidak berubah sama sekali.
 * 2. Tabel baru user_identities: menautkan user ke identitas provider eksternal
 *    (kunci = provider + provider_subject, yaitu claim `sub` dari Google, bukan email).
 */
export class AddGoogleAuth1794700000000 implements MigrationInterface {
  name = 'AddGoogleAuth1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "user_identities" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "provider" character varying(30) NOT NULL,
        "provider_subject" character varying(255) NOT NULL,
        "email" character varying(255),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_user_identities_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_user_identities_provider_subject" UNIQUE ("provider", "provider_subject"),
        CONSTRAINT "UQ_user_identities_user_provider" UNIQUE ("user_id", "provider"),
        CONSTRAINT "FK_user_identities_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Jangan pernah memaksa NOT NULL bila sudah ada akun Google-only:
    // migrasi akan gagal dengan pesan jelas, bukan merusak/menghapus data.
    const [{ count }] = await queryRunner.query(
      `SELECT COUNT(*)::int AS count FROM "users" WHERE "password_hash" IS NULL`,
    );
    if (count > 0) {
      throw new Error(
        `Revert dibatalkan: ${count} user tidak punya password_hash (akun Google-only). ` +
          'Tangani akun tersebut terlebih dahulu sebelum revert.',
      );
    }

    await queryRunner.query(`DROP TABLE "user_identities"`);
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL`,
    );
  }
}
