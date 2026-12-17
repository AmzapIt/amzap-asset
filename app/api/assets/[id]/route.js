import { validateAssetLookups } from "@/lib/master-data";
import { getDbPool, query } from "@/lib/db";
import { requirePermission } from "@/lib/access";
import { loadAccountPermissions } from "@/lib/permissions";
import { logAction } from "@/lib/log-action";
import { changedFields } from "@/lib/activity-log";
import { auth } from "@/auth";
import { parseAssetDisposalReason, recordAssetEdit } from "@/lib/asset-history";
import { isStockLocation } from "@/lib/stock-locations";
import { parseSubtypeId, validateAssetSubtype } from "@/lib/asset-subtypes";
import { AssetWorkflowError } from "@/lib/asset-scan";
import { AssetDeleteError, deleteAsset, getAssetDeleteBlockers } from "@/lib/asset-delete";
import { parseAssetDetails } from "@/lib/asset-categories";
import {
  parseAssetAdditional,
  saveAssetAdditional,
} from "@/lib/asset-additional";

export const runtime = "nodejs";

// ==================================================
// GET /api/assets/[id]
//
// โหลด Asset รายตัวสำหรับหน้ารายละเอียดและหน้าแก้ไข
// คืนข้อมูล Asset พร้อม Asset Type และ Asset Owner
// โดยยังแสดง Owner เดิมได้แม้พนักงานถูกเปลี่ยนเป็น Inactive
// ==================================================
async function canDeleteAsset() {
  const session = await auth();
  if (!session?.user?.id) return false;
  const account = await loadAccountPermissions({ query }, session.user.id);
  return Boolean(account?.can("asset.delete"));
}

export async function GET(request, { params }) {
  const denied = await requirePermission(request, "asset.view");
  if (denied) return denied;

  try {
    // Next.js 16 รับ params เป็น Promise
    const { id } = await params;

    // ==================================================
    // ตรวจสอบว่า id เป็นเลขจำนวนเต็มบวก
    // ป้องกันค่าผิดรูปแบบเข้ามา Query
    // ==================================================
    if (!/^[1-9]\d*$/.test(id)) {
      return Response.json(
        {
          success: false,
          error: "Invalid asset ID",
        },
        {
          status: 400,
        }
      );
    }

    // ==================================================
    // ดึงข้อมูล Asset
    //
    // ใช้ a.* เพื่อเอาคอลัมน์ของ assets ทั้งหมด
    // และดึงชื่อ Asset Type กับ Owner เดิมมาด้วย
    // LEFT JOIN โดยไม่กรอง status เพื่อให้ Owner ที่ Inactive ยังแสดงชื่อได้
    // หากไม่มี Owner จะยังคืน Asset ตามเดิม โดยชื่อและสถานะ Owner เป็น null
    // ==================================================
    const result = await query(
      `
        SELECT
          a.*,
          -- ส่ง DATE เป็น yyyy-mm-dd โดยตรง ไม่แปลงผ่าน JavaScript Date/UTC
          -- ป้องกันวันที่ถอยหนึ่งวันทุกครั้งที่เปิดฟอร์มแล้วบันทึก
          a.received_date::text AS received_date,
          a.purchase_date::text AS purchase_date,
          a.warranty_start::text AS warranty_start,
          a.warranty_end::text AS warranty_end,
          t.name AS asset_type,
          t.prefix AS asset_type_prefix,
          category.name AS asset_category,
          category.form_type AS asset_form_type,
          subtype.name AS asset_subtype,
          registration_site.site_code AS registration_site_code,
          registration_site.name AS registration_site_name,
          u.full_name AS asset_owner_name,
          u.nickname AS asset_owner_nickname,
          u.is_active AS asset_owner_is_active,
          owner_location.name AS asset_owner_location_name
        FROM public.assets a
        LEFT JOIN public.asset_types t
          ON t.id = a.asset_type_id
        LEFT JOIN public.asset_categories category
          ON category.id = t.category_id
        LEFT JOIN public.asset_subtypes subtype
          ON subtype.id = a.subtype_id
        LEFT JOIN public.asset_registration_sites registration_site
          ON registration_site.id = a.registration_site_id
        LEFT JOIN public."user" u
          ON u.id = a.asset_owner_id
        LEFT JOIN public.locations owner_location
          ON owner_location.id = u.location_id
        WHERE a.id = $1
        LIMIT 1
      `,
      [id]
    );

    // Asset ที่พบ
    const asset = result.rows[0];

    // ==================================================
    // ถ้าไม่พบ Asset
    // ==================================================
    if (!asset) {
      return Response.json(
        {
          success: false,
          error: "Asset not found",
        },
        {
          status: 404,
        }
      );
    }

    // ==================================================
    // ส่งข้อมูลกลับไปให้หน้า Edit
    // ==================================================
    const [
      technicalResult,
      securityResult,
      documentsResult,
      maintenanceResult,
    ] =
      await Promise.all([
        query("SELECT * FROM public.asset_technical WHERE asset_id=$1", [id]),
        query(
          `SELECT *, last_security_check::text AS last_security_check,
                     last_asset_check::text AS last_asset_check
             FROM public.asset_security WHERE asset_id=$1`,
          [id],
        ),
        query(
          `SELECT id, document_type, file_name, storage_path, mime_type,
                  file_size_bytes, is_primary_photo, created_at
             FROM public.asset_documents WHERE asset_id=$1 ORDER BY id DESC`,
          [id],
        ),
        query(
          `SELECT id, maintenance_type, description, status,
                  (reported_at AT TIME ZONE 'Asia/Bangkok')::date::text AS reported_at,
                  (completed_at AT TIME ZONE 'Asia/Bangkok')::date::text AS completed_at,
                  sent_at::text AS sent_at, sent_to,
                  expected_return_at::text AS expected_return_at,
                  vendor_id, cost, notes, created_at
             FROM public.asset_maintenance WHERE asset_id=$1 ORDER BY id DESC`,
          [id],
        ),
      ]);

    return Response.json({
      success: true,
      asset,
      // เฉพาะ Admin: null = ไม่มีสิทธิ์ลบ, [] = ลบได้, อื่น ๆ = เหตุผลที่ลบไม่ได้
      delete_blockers: (await canDeleteAsset()) ? await getAssetDeleteBlockers({ query }, id) : null,
      additional: {
        technical: technicalResult.rows[0] || null,
        security: securityResult.rows[0] || null,
        documents: documentsResult.rows,
        maintenance: maintenanceResult.rows,
      },
    });

  } catch (error) {
    // แสดง Error ใน Terminal ฝั่ง Server
    console.error(
      "GET /api/assets/[id] error:",
      error
    );

    return Response.json(
      {
        success: false,
        error: "Unable to load asset",
      },
      {
        status: 500,
      }
    );
  }
}

// ==================================================
// PATCH /api/assets/[id]
//
// ใช้แก้ไขข้อมูล Asset รายตัว
//
// หมายเหตุ:
// - ไม่แก้ asset_code
// - ไม่แก้ asset_type_id
// - ไม่แก้ code_year
//
// เพราะ Database มี trigger protect_asset_identity()
// ป้องกันข้อมูล Identity เหล่านี้อยู่
// ==================================================
export async function PATCH(request, { params }) {
  // ==================================================
  // Permission
  // Admin / IT Staff เท่านั้นที่แก้ Asset ได้
  // ==================================================
  const denied = await requirePermission(request, "asset.edit");

  if (denied) {
    return denied;
  }
  try {
    // Next.js 16 รับ params เป็น Promise
    const { id } = await params;

    // ==================================================
    // ตรวจสอบ Asset ID
    // ==================================================
    if (!/^[1-9]\d*$/.test(id)) {
      return Response.json(
        {
          success: false,
          error: "Invalid asset ID",
        },
        {
          status: 400,
        }
      );
    }

    // อ่านข้อมูล JSON ที่ Frontend ส่งมา
    const body = await request.json();
    // Owner, Department and Location are Movement fields. Generic Edit only
    // validates Vendor and cannot bypass asset_movements history.
    try { await validateAssetLookups({ vendor: body.vendor },id); } catch (error) { return Response.json({ error: error.message }, { status: 400 }); }

    // ==================================================
    // Purchase Price
    //
    // "" -> NULL
    // "12000" -> 12000
    // ==================================================
    const purchasePrice =
      body.purchasePrice === "" ||
      body.purchasePrice == null
        ? null
        : Number(body.purchasePrice);

    if (
      purchasePrice !== null &&
      (
        !Number.isFinite(purchasePrice) ||
        purchasePrice < 0
      )
    ) {
      return Response.json(
        {
          success: false,
          error: "Invalid purchase price",
        },
        {
          status: 400,
        }
      );
    }

    let additional;
    try {
      additional = parseAssetAdditional(body);
    } catch (error) {
      return Response.json({ error: error.message }, { status: 400 });
    }

    const session = await auth();
    const client = await getDbPool().connect();

    // ==================================================
    // UPDATE Asset
    //
    // ใช้ parameter $1, $2, ...
    // ไม่เอาค่าจากผู้ใช้ต่อ SQL โดยตรง
    // ==================================================
    try {
      await client.query("BEGIN");
      const existing = (await client.query(
        `SELECT *,received_date::text AS received_date,purchase_date::text AS purchase_date,
          warranty_start::text AS warranty_start,warranty_end::text AS warranty_end,
          (SELECT name FROM public.asset_subtypes WHERE id=assets.subtype_id) AS subtype
          FROM public.assets WHERE id=$1 FOR UPDATE`,
        [id],
      )).rows[0];
      if (!existing) {
        await client.query("ROLLBACK");
        return Response.json({ error: "Asset not found" }, { status: 404 });
      }
      // ประเภทย่อยเปลี่ยนได้ แต่ต้องอยู่ในประเภทหลักเดิมของ Asset
      let subtypeId = existing.subtype_id;
      if (Object.hasOwn(body, "subtypeId")) {
        try {
          subtypeId = await validateAssetSubtype(
            client, parseSubtypeId(body.subtypeId), existing.asset_type_id, existing.subtype_id,
          );
        } catch (error) {
          if (!(error instanceof AssetWorkflowError)) throw error;
          await client.query("ROLLBACK");
          return Response.json({ error: error.message }, { status: 400 });
        }
      }
      // ช่องเฉพาะของหมวดที่ไม่ใช่ IT · ไม่ส่ง details มา = คงค่าเดิม
      let details = null;
      if (Object.hasOwn(body, "details")) {
        const type = (await client.query(
          `SELECT t.prefix, c.form_type FROM public.asset_types t
           JOIN public.asset_categories c ON c.id=t.category_id WHERE t.id=$1`,
          [existing.asset_type_id],
        )).rows[0];
        try {
          details = parseAssetDetails(body.details, type);
        } catch (error) {
          await client.query("ROLLBACK");
          return Response.json({ error: error.message }, { status: 400 });
        }
      }
      if (additional.maintenance?.sentAt && body.status !== "Repair") {
        await client.query("ROLLBACK");
        return Response.json(
          { error: "เมื่อลงบันทึกส่งซ่อม ต้องเปลี่ยน Asset Status เป็น Repair ด้วย" },
          { status: 409 },
        );
      }
      // ตัดจำหน่าย หรือยกเลิกตัดจำหน่าย ต้องมีสิทธิ์ asset.dispose เพิ่มจาก asset.edit
      if ((body.status === "Disposed") !== (existing.status === "Disposed")) {
        const deniedDispose = await requirePermission(request, "asset.dispose");
        if (deniedDispose) {
          await client.query("ROLLBACK");
          return deniedDispose;
        }
      }
      let eventReason;
      try {
        eventReason = parseAssetDisposalReason(body.status, existing.status, body.disposalReason);
      } catch (error) {
        await client.query("ROLLBACK");
        return Response.json({ error: error.message }, { status: error.status || 400 });
      }
      if (body.status !== existing.status) {
        if (existing.status === "Repair" && body.status === "In Stock") {
          await client.query("ROLLBACK");
          return Response.json(
            { error: "กรุณาบันทึกซ่อมเสร็จ / พร้อมเบิกจากหน้า Asset Detail เพื่อเก็บผลการซ่อม" },
            { status: 409 },
          );
        }
        const openAssignment = await client.query(
          "SELECT 1 FROM public.asset_assignments WHERE asset_id=$1 AND returned_date IS NULL LIMIT 1",
          [id],
        );
        if (existing.status === "In Use" || openAssignment.rowCount || body.status === "In Use") {
          await client.query("ROLLBACK");
          return Response.json(
            { error: "เปลี่ยนสถานะการครอบครองผ่านการรับคืนหรือมอบหมายในหน้า Asset Detail" },
            { status: 409 },
          );
        }
        if (body.status === "In Stock") {
          if (!(await isStockLocation(client, existing.location_id))) {
            await client.query("ROLLBACK");
            return Response.json(
              { error: "ต้องย้าย Asset เข้าคลังก่อนเปลี่ยนเป็น In Stock" },
              { status: 409 },
            );
          }
        }
      }
      const result = await client.query(
      `
        UPDATE public.assets
        SET
          asset_name = $1,
          brand = $2,
          model = $3,
          serial_number = $4,
          computer_name = $5,
          description = $6,
          status = $7,
          received_date = $8,
          purchase_date = $9,
          purchase_price = $10,
          po_number = $11,
          invoice_number = $12,
          warranty_start = $13,
          warranty_end = $14,
          warranty_type = $15,
          cost_center = $16,
          notes = $17,
          vendor_id = CASE WHEN $19 THEN $20::bigint ELSE vendor_id END,
          subtype_id = $21::bigint,
          -- จดเฉพาะตอนวางข้อมูลจากสคริปต์ ไม่ใช่พิมพ์แก้เอง
          specs_imported_at = CASE WHEN $22::boolean THEN NOW() ELSE specs_imported_at END,
          details = COALESCE($23::jsonb, details),
          updated_at = NOW()
        WHERE id = $18
        RETURNING *,received_date::text AS received_date,purchase_date::text AS purchase_date,
          warranty_start::text AS warranty_start,warranty_end::text AS warranty_end,
          (SELECT name FROM public.asset_subtypes WHERE id=$21::bigint) AS subtype
      `,
      [
        body.assetName?.trim() || null,
        body.brand?.trim() || null,
        body.model?.trim() || null,
        body.serialNumber?.trim() || null,
        body.computerName?.trim() || null,
        body.description?.trim() || null,
        body.status || null,
        body.receivedDate || null,
        body.purchaseDate || null,
        purchasePrice,
        body.poNumber?.trim() || null,
        body.invoiceNumber?.trim() || null,
        body.warrantyStart || null,
        body.warrantyEnd || null,
        body.warrantyType?.trim() || null,
        body.costCenter?.trim() || null,
        body.notes?.trim() || null,
        id,
        // Vendor ยังแก้ในหน้า Edit ได้ตามเดิม ส่วน Movement fields ไม่อยู่ใน UPDATE นี้
        Object.hasOwn(body, "vendor"), body.vendor || null,
        subtypeId,
        body.specsImported === true,
        details === null ? null : JSON.stringify(details),
      ]
    );

    // ==================================================
    // ไม่พบ Asset
    // ==================================================
      if (result.rowCount === 0) {
        await client.query("ROLLBACK");
      return Response.json(
        {
          success: false,
          error: "Asset not found",
        },
        {
          status: 404,
        }
      );
      }

      await saveAssetAdditional(client, id, additional, String(session.user.id));
      await recordAssetEdit(client, id, String(session.user.id), existing, result.rows[0], eventReason);
      await client.query("COMMIT");
      const changed = changedFields(existing, result.rows[0]);
      await logAction({ category: "asset",
        action: result.rows[0].status === "Disposed" && existing.status !== "Disposed" ? "ตัดจำหน่าย Asset" : "แก้ไข Asset",
        assetId: id, detail: [eventReason, changed.length ? `แก้ ${changed.join(", ")}` : "แก้ข้อมูลเพิ่มเติม"].filter(Boolean).join(" · "),
        accountId: String(session.user.id) });

    // ==================================================
    // ส่ง Asset ที่ Update แล้วกลับไป
    // ==================================================
      return Response.json({
        success: true,
        asset: result.rows[0],
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

  } catch (error) {
    console.error(
      "PATCH /api/assets/[id] error:",
      error
    );

    return Response.json(
      {
        success: false,
        error: "Unable to update asset",
      },
      {
        status: 500,
      }
    );
  }
}

// ==================================================
// DELETE /api/assets/[id]
//
// ลบ Asset (Admin เท่านั้น) body: { reason, confirmCode }
// ลบได้ทุกเครื่องที่ไม่มีคนถืออยู่ ก่อนลบเก็บสำเนาไว้ใน deleted_assets
// ==================================================
export async function DELETE(request, { params }) {
  const denied = await requirePermission(request, "asset.delete");
  if (denied) return denied;

  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id)) {
    return Response.json({ success: false, error: "Invalid asset ID" }, { status: 400 });
  }

  let body;
  try { body = await request.json(); } catch { body = {}; }

  try {
    const session = await auth();
    const accountId = session?.user?.id ? String(session.user.id) : null;
    const asset = await deleteAsset(getDbPool(), id, body, accountId);
    await logAction({
      category: "asset",
      action: "ลบ Asset",
      ref: asset.asset_code,
      href: "/assets",
      detail: [asset.asset_name, asset.serial_number && `S/N ${asset.serial_number}`, `เหตุผล: ${asset.reason}`, `สำเนา #${asset.archiveId}`]
        .filter(Boolean).join(" · "),
      accountId,
    });
    return Response.json({ success: true, deleted: { id: String(asset.id), asset_code: asset.asset_code } });
  } catch (error) {
    if (error instanceof AssetDeleteError) {
      return Response.json(
        { success: false, error: error.message, blockers: error.blockers },
        { status: error.status },
      );
    }
    console.error("DELETE /api/assets/[id] error:", error);
    return Response.json({ success: false, error: "ไม่สามารถลบ Asset ได้" }, { status: 500 });
  }
}
