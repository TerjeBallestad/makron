using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Makron.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSubmitsAndApprovals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "frozen_amount",
                table: "entries",
                type: "numeric(14,2)",
                precision: 14,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "frozen_rate",
                table: "entries",
                type: "numeric(12,2)",
                precision: 12,
                scale: 2,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "segment_approvals",
                columns: table => new
                {
                    membership_id = table.Column<Guid>(type: "uuid", nullable: false),
                    segment_start = table.Column<DateOnly>(type: "date", nullable: false),
                    approved_by = table.Column<Guid>(type: "uuid", nullable: false),
                    approved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_segment_approvals", x => new { x.membership_id, x.segment_start });
                    table.CheckConstraint("ck_segment_approvals_start", "extract(isodow FROM segment_start) = 1 OR extract(day FROM segment_start) = 1");
                    table.ForeignKey(
                        name: "fk_segment_approvals_memberships_approved_by",
                        column: x => x.approved_by,
                        principalTable: "memberships",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_segment_approvals_memberships_membership_id",
                        column: x => x.membership_id,
                        principalTable: "memberships",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "segment_submits",
                columns: table => new
                {
                    membership_id = table.Column<Guid>(type: "uuid", nullable: false),
                    segment_start = table.Column<DateOnly>(type: "date", nullable: false),
                    submitted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_segment_submits", x => new { x.membership_id, x.segment_start });
                    table.CheckConstraint("ck_segment_submits_start", "extract(isodow FROM segment_start) = 1 OR extract(day FROM segment_start) = 1");
                    table.ForeignKey(
                        name: "fk_segment_submits_memberships_membership_id",
                        column: x => x.membership_id,
                        principalTable: "memberships",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "ck_entries_frozen",
                table: "entries",
                sql: "frozen_rate IS NULL OR frozen_amount IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_segment_approvals_approved_by",
                table: "segment_approvals",
                column: "approved_by");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "segment_approvals");

            migrationBuilder.DropTable(
                name: "segment_submits");

            migrationBuilder.DropCheckConstraint(
                name: "ck_entries_frozen",
                table: "entries");

            migrationBuilder.DropColumn(
                name: "frozen_amount",
                table: "entries");

            migrationBuilder.DropColumn(
                name: "frozen_rate",
                table: "entries");
        }
    }
}
