"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { compareNaturalText } from "@/lib/asset-sort";
import AssetNote from "./AssetNote";
import AssetPhotoPreview from "./AssetPhotoPreview";
import AssetSpecs from "./AssetSpecs";
import { ASSET_ISSUES } from "@/lib/dashboard-summary";
import { displayedCounts, filterAssets } from "@/lib/asset-list-filters";

const ASSET_LIST_STORAGE_KEY = "amzap:asset-list-state:v1";
const DEFAULT_SORT_CONFIG = {
  key: "asset_code",
  direction: "asc",
};
const SORT_KEYS = new Set([
  "asset_code",
  "asset_type",
  "serial_number",
  "brand_model",
  "current_holder",
  "location",
  "status",
  "received_date",
]);

function storedText(value) {
  return typeof value === "string" && value.length <= 500 ? value : "";
}

// ==================================================
// 1. สีของ Status
// ใช้แสดงสถานะให้อ่านง่ายขึ้น
// ==================================================
const statusColors = {
  "In Stock": "bg-blue-100 text-blue-800",
  "In Use": "bg-green-100 text-green-800",
  Repair: "bg-yellow-100 text-yellow-800",
  Spare: "bg-purple-100 text-purple-800",
  Retired: "bg-gray-200 text-gray-700",
  Disposed: "bg-gray-200 text-gray-700",
  Lost: "bg-red-100 text-red-800",
};

function toSortableDate(value) {
  if (!value) {
    return "";
  }

  const parts = String(value).split("/");

  if (parts.length !== 3) {
    return String(value);
  }

  const [day, month, year] = parts;

  return `${year}-${month}-${day}`;
}

function SortableHeader({
  label,
  sortKey,
  sortConfig,
  onSort,
  className = "",
}) {
  const icon =
    sortConfig.key !== sortKey
      ? "↕"
      : sortConfig.direction === "asc"
        ? "↑"
        : "↓";

  return (
    <th
      scope="col"
      className={`whitespace-nowrap px-5 py-4 text-xs font-semibold text-slate-500 ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1.5 rounded transition hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500"
      >
        <span>{label}</span>
        <span
          className={
            sortConfig.key === sortKey ? "text-blue-600" : "text-slate-400"
          }
        >
          {icon}
        </span>
      </button>
    </th>
  );
}

// ==================================================
// 2. Component รับข้อมูลจากหน้า Assets
// assets คือ Array ที่ PostgreSQL ส่งมา
// ==================================================
// linkFilters: ตัวกรองจากลิงก์ Dashboard ใช้แทนค่าที่จำไว้ และไม่บันทึกทับค่าที่จำไว้
// Asset ส่วนกลางไม่มีผู้ถือ แสดง "ส่วนกลาง" และแผนกที่ดูแล (ถ้ามี) แทน
function holderLabel(asset) {
  if (asset.is_shared) return ["ส่วนกลาง", asset.shared_department].filter(Boolean).join(" · ");
  return asset.current_holder || "-";
}

// categories: ชื่อหมวดจาก Master เรียงตามลำดับที่สร้าง (getAssetCategoryNames)
export default function AssetTable({ assets, categories = [], linkFilters = null, today = "" }) {
  // เก็บข้อความที่ผู้ใช้พิมพ์ค้นหา
  const [searchText, setSearchText] = useState("");

  // หมวด: ชื่อหมวดจาก Master · "" = ทุกหมวด
  const [selectedCategory, setSelectedCategory] = useState(linkFilters?.category || "");

  // เก็บประเภทที่เลือก เช่น Monitor
  const [selectedType, setSelectedType] = useState(linkFilters?.type || "");
  // ประเภทย่อย ใช้ได้เมื่อเลือก Asset Type แล้ว · "__none__" = ยังไม่ระบุประเภทย่อย
  const [selectedSubtype, setSelectedSubtype] = useState("");

  // เก็บสถานะที่เลือก เช่น In Use
  const [selectedStatus, setSelectedStatus] = useState(linkFilters?.status || "");

  // Location และสถานะการครอบครองช่วยแยกรายการที่ต้องติดตามได้เร็วขึ้น
  const [selectedLocation, setSelectedLocation] = useState(linkFilters?.location || "");
  const [selectedHolder, setSelectedHolder] = useState("");
  const issue = linkFilters?.issue ? ASSET_ISSUES[linkFilters.issue] : null;

  // ป้องกันค่าเริ่มต้นเขียนทับ sessionStorage ก่อนอ่านค่าที่เคยใช้เสร็จ
  const [hasRestoredFilters, setHasRestoredFilters] = useState(false);

  // ==================================================
  // เก็บข้อมูลการเรียง
  //
  // ค่าเริ่มต้น:
  // asset_code จากน้อยไปมาก
  // ==================================================
  const [sortConfig, setSortConfig] = useState(DEFAULT_SORT_CONFIG);

  // ใช้เปลี่ยนหน้าเมื่อผู้ใช้คลิกแถว
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const lastRefreshAt = useRef(0);

  function refreshAssets() {
    lastRefreshAt.current = Date.now();
    startRefresh(() => router.refresh());
  }

  // เมื่อกลับมาเปิดแท็บเดิม ให้ขอข้อมูลล่าสุด โดยไม่ยิงซ้ำถี่ ๆ ตอนสลับหน้าต่าง
  useEffect(() => {
    lastRefreshAt.current = Date.now();

    function refreshOnReturn() {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRefreshAt.current >= 15000
      ) {
        lastRefreshAt.current = Date.now();
        startRefresh(() => router.refresh());
      }
    }

    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [router]);

  // จำ Search / Filter / Sort ภายใน Browser tab เดิม เมื่อออกไปหน้าอื่นแล้วกลับมา
  useEffect(() => {
    if (linkFilters) return;
    const restoreTimer = window.setTimeout(() => {
      try {
        const storedValue = window.sessionStorage.getItem(
          ASSET_LIST_STORAGE_KEY,
        );

        if (storedValue) {
          const stored = JSON.parse(storedValue);

          if (stored && typeof stored === "object" && !Array.isArray(stored)) {
            setSearchText(storedText(stored.searchText));
            setSelectedCategory(storedText(stored.selectedCategory));
            setSelectedType(storedText(stored.selectedType));
            setSelectedSubtype(storedText(stored.selectedSubtype));
            setSelectedStatus(storedText(stored.selectedStatus));
            setSelectedLocation(storedText(stored.selectedLocation));
            setSelectedHolder(
              ["", "assigned", "shared", "unassigned"].includes(stored.selectedHolder)
                ? stored.selectedHolder
                : "",
            );

            if (
              stored.sortConfig &&
              SORT_KEYS.has(stored.sortConfig.key) &&
              ["asc", "desc"].includes(stored.sortConfig.direction)
            ) {
              setSortConfig({
                key: stored.sortConfig.key,
                direction: stored.sortConfig.direction,
              });
            }
          }
        }
      } catch (error) {
        console.warn("Restore Asset filters error:", error);
        window.sessionStorage.removeItem(ASSET_LIST_STORAGE_KEY);
      } finally {
        setHasRestoredFilters(true);
      }
    }, 0);

    return () => window.clearTimeout(restoreTimer);
  }, [linkFilters]);

  useEffect(() => {
    if (!hasRestoredFilters) return;

    try {
      window.sessionStorage.setItem(
        ASSET_LIST_STORAGE_KEY,
        JSON.stringify({
          searchText,
          selectedCategory,
          selectedType,
          selectedSubtype,
          selectedStatus,
          selectedLocation,
          selectedHolder,
          sortConfig,
        }),
      );
    } catch (error) {
      console.warn("Save Asset filters error:", error);
    }
  }, [
    hasRestoredFilters,
    searchText,
    selectedCategory,
    selectedHolder,
    selectedLocation,
    selectedStatus,
    selectedSubtype,
    selectedType,
    sortConfig,
  ]);

  // ==================================================
  // 3. สร้างตัวเลือก Filter และจำนวนรายการจากข้อมูลจริง
  // เมื่อเพิ่ม Type, Status หรือ Location ใหม่ Dropdown จะอัปเดตตามข้อมูลอัตโนมัติ
  // ==================================================
  const filterOptions = useMemo(() => {
    const statuses = new Set(assets.map((asset) => asset.status).filter(Boolean));
    const knownStatuses = Object.keys(statusColors).filter((status) => statuses.has(status));
    const additionalStatuses = [...statuses]
      .filter((status) => !statusColors[status])
      .sort(compareNaturalText);
    const distinct = (key) => [...new Set(assets.map((asset) => asset[key]).filter(Boolean))].sort(compareNaturalText);

    // ตัวเลือกมาจากข้อมูลทั้งหมด จึงไม่หายไปเมื่อกรอง (ตัวที่ไม่มีเครื่องตรงเงื่อนไขแสดงเป็น 0)
    // ประเภท → หมวด ใช้ซ่อนประเภทที่ไม่อยู่ในหมวดที่เลือก
    const typeCategory = new Map(assets.map((asset) => [asset.asset_type, asset.asset_category]));
    return {
      types: distinct("asset_type"),
      typeCategory,
      statuses: [...knownStatuses, ...additionalStatuses],
      locations: distinct("location"),
      hasUnlocated: assets.some((asset) => !asset.location),
    };
  }, [assets]);

  // ตัวเลือกประเภทย่อยของ Asset Type ที่เลือกอยู่
  const subtypeOptions = useMemo(() => {
    if (!selectedType) return { names: [], hasNone: false };
    const ofType = assets.filter((asset) => asset.asset_type === selectedType);
    return {
      names: [...new Set(ofType.map((asset) => asset.asset_subtype).filter(Boolean))].sort(compareNaturalText),
      hasNone: ofType.some((asset) => !asset.asset_subtype),
    };
  }, [assets, selectedType]);

  // ==================================================
  // 4. กรองข้อมูลด้วย JavaScript (ไม่ได้แก้หรือลบข้อมูลใน PostgreSQL)
  // ตารางและตัวเลขในตัวกรองใช้เงื่อนไขชุดเดียวกันจาก lib/asset-list-filters.js
  // ตัวเลขแต่ละช่องนับตามตัวกรองช่องอื่น แต่ไม่นับตามช่องตัวเอง
  // ==================================================
  const activeFilters = useMemo(() => ({
    search: searchText,
    issue: issue ? linkFilters.issue : "",
    category: selectedCategory,
    type: selectedType,
    subtype: selectedSubtype,
    status: selectedStatus,
    location: selectedLocation,
    holder: selectedHolder,
  }), [issue, linkFilters, searchText, selectedCategory, selectedHolder, selectedLocation, selectedStatus, selectedSubtype, selectedType]);

  const filteredAssets = useMemo(
    () => filterAssets(assets, activeFilters, { today }),
    [assets, activeFilters, today],
  );

  const counts = useMemo(
    () => displayedCounts(assets, activeFilters, { today }),
    [assets, activeFilters, today],
  );

  // ==================================================
  // 5. ฟังก์ชันแปลงวันที่
  //
  // หน้า Assets รับวันที่มาเป็น:
  // dd/mm/yyyy
  //
  // เช่น:
  // 18/09/2026
  //
  // ตอน Sort ต้องแปลงเป็น:
  // 2026-09-18
  // ==================================================
  // ==================================================
  // 6. เรียงข้อมูลหลัง Search / Filter
  // ==================================================
  const sortedAssets = useMemo(
    () =>
      [...filteredAssets].sort((a, b) => {
      const key = sortConfig.key;

      let valueA;
      let valueB;

      // ==================================================
      // Brand / Model
      //
      // ใช้ค่ารวมเหมือนที่หน้า Table แสดงจริง
      // ==================================================
      if (key === "brand_model") {
        valueA = [a.brand, a.model]
          .filter(Boolean)
          .join(" ");

        valueB = [b.brand, b.model]
          .filter(Boolean)
          .join(" ");
      }

      // ==================================================
      // วันที่รับเข้า
      // ==================================================
      else if (key === "received_date") {
        valueA = toSortableDate(
          a.received_date
        );

        valueB = toSortableDate(
          b.received_date
        );
      }

      // ==================================================
      // Field ปกติ
      // ==================================================
      else {
        valueA = a[key];
        valueB = b[key];
      }

      // null / undefined ให้เป็นข้อความว่าง
      valueA = valueA ?? "";
      valueB = valueB ?? "";

      // ==================================================
      // Natural order without a machine-dependent locale
      //
      // ทำให้:
      // 001
      // 002
      // 010
      //
      // เรียงถูกต้อง
      // ==================================================
      const result = compareNaturalText(valueA, valueB);

      return sortConfig.direction === "asc"
        ? result
        : -result;
      }),
    [filteredAssets, sortConfig],
  );

  // ==================================================
  // 7. เมื่อกดหัวตาราง
  //
  // กดครั้งแรก:
  // ASC
  //
  // กดซ้ำ:
  // DESC
  // ==================================================
  function handleSort(key) {
    setSortConfig((previous) => {
      // ถ้ากด Column เดิม
      if (previous.key === key) {
        return {
          key,
          direction:
            previous.direction === "asc"
              ? "desc"
              : "asc",
        };
      }

      // ถ้าเปลี่ยนไป Column ใหม่
      // เริ่มจาก ASC
      return {
        key,
        direction: "asc",
      };
    });
  }

  const sortableHeaderProps = { sortConfig, onSort: handleSort };

  const activeFilterCount = [
    searchText.trim(),
    selectedCategory,
    selectedType,
    selectedSubtype,
    selectedStatus,
    selectedLocation,
    selectedHolder,
    issue,
  ].filter(Boolean).length;

  function resetFilters() {
    if (linkFilters) {
      // ออกจากตัวกรองของลิงก์ และไม่กลับไปใช้ค่าที่จำไว้ ให้เห็นทุกรายการ
      try { window.sessionStorage.removeItem(ASSET_LIST_STORAGE_KEY); } catch { /* ไม่จำค่าก็ใช้งานได้ */ }
      router.replace("/assets");
      return;
    }
    setSearchText("");
    setSelectedCategory("");
    setSelectedType("");
    setSelectedSubtype("");
    setSelectedStatus("");
    setSelectedLocation("");
    setSelectedHolder("");
  }

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* ==========================================
          SEARCH & FILTER
      ========================================== */}
      <div className="border-b border-slate-200 bg-slate-50/60 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">ค้นหาและกรอง Asset</h2>
            <p className="mt-1 text-sm text-slate-500">
              เลือกหลายเงื่อนไขพร้อมกัน ระบบจะจำค่าไว้เมื่อกลับมาหน้านี้
            </p>
          </div>

          {linkFilters && (
            <p className="order-last w-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
              กำลังกรองจาก Dashboard{issue ? `: ${issue.label}` : ""}
            </p>
          )}

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* หมวด: กดสลับได้ทันที · ตัวเลขนับตามตัวกรองอื่นที่เลือกอยู่ */}
            <div role="group" aria-label="หมวด Asset" className="flex w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:w-auto">
              {[{ value: "", label: "ทั้งหมด" }, ...categories.map((name) => ({ value: name, label: name }))].map((category) => {
                const active = selectedCategory === category.value;
                return (
                  <button
                    key={category.value || "all"}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedCategory(category.value);
                      // ประเภทที่เลือกไว้อาจไม่อยู่ในหมวดใหม่
                      if (category.value && selectedType && filterOptions.typeCategory.get(selectedType) !== category.value) {
                        setSelectedType("");
                        setSelectedSubtype("");
                      }
                    }}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-blue-500 ${active ? "bg-slate-900 text-white" : counts.category[category.value] ? "text-slate-700 hover:bg-slate-100" : "text-slate-400 hover:bg-slate-100"}`}
                  >
                    {category.label} ({counts.category[category.value] ?? 0})
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={refreshAssets}
              disabled={isRefreshing}
              className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-wait disabled:opacity-60"
            >
              {isRefreshing ? "กำลังรีเฟรช..." : "รีเฟรชข้อมูล"}
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                ล้าง Filter ทั้งหมด ({activeFilterCount})
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {/* ช่องค้นหา */}
        <div className="sm:col-span-2 xl:col-span-2">
          <label
            htmlFor="assetSearch"
            className="mb-2 block text-sm font-medium text-slate-700"
          >
            ค้นหา
          </label>

          <input
            id="assetSearch"
            type="search"
            value={searchText}
            onChange={(event) =>
              setSearchText(
                event.target.value
              )
            }
            placeholder="รหัส, Serial, ชื่อ Asset, ผู้ครอบครอง..."
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        {/* กรองประเภท */}
        <div>
          <label
            htmlFor="typeFilter"
            className="mb-2 block text-sm font-medium"
          >
            Asset Type
          </label>

          <select
            id="typeFilter"
            value={selectedType}
            onChange={(event) => {
              setSelectedType(event.target.value);
              setSelectedSubtype("");
            }}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">ทุกประเภท ({counts.type[""]})</option>

            {filterOptions.types.filter((type) => !selectedCategory || filterOptions.typeCategory.get(type) === selectedCategory).map((type) => (
              <option
                key={type}
                value={type}
                className={counts.type[type] ? undefined : "text-slate-400"}
              >
                {type} ({counts.type[type] ?? 0})
              </option>
            ))}
          </select>
        </div>

        {/* กรองประเภทย่อย: แสดงเมื่อ Asset Type ที่เลือกมีประเภทย่อย */}
        {selectedType && subtypeOptions.names.length > 0 && (
          <div>
            <label
              htmlFor="subtypeFilter"
              className="mb-2 block text-sm font-medium"
            >
              ประเภทย่อย
            </label>
            <select
              id="subtypeFilter"
              value={selectedSubtype}
              onChange={(event) => setSelectedSubtype(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">ทุกประเภทย่อย ({counts.subtype?.[""] ?? 0})</option>
              {subtypeOptions.names.map((name) => (
                <option key={name} value={name} className={counts.subtype?.[name] ? undefined : "text-slate-400"}>
                  {name} ({counts.subtype?.[name] ?? 0})
                </option>
              ))}
              {subtypeOptions.hasNone && (
                <option value="__none__" className={counts.subtype?.__none__ ? undefined : "text-slate-400"}>ยังไม่ระบุ ({counts.subtype?.__none__ ?? 0})</option>
              )}
            </select>
          </div>
        )}

        {/* กรองสถานะ */}
        <div>
          <label
            htmlFor="statusFilter"
            className="mb-2 block text-sm font-medium"
          >
            Status
          </label>

          <select
            id="statusFilter"
            value={selectedStatus}
            onChange={(event) =>
              setSelectedStatus(
                event.target.value
              )
            }
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">ทุกสถานะ ({counts.status[""]})</option>

            {filterOptions.statuses.map((status) => (
              <option
                key={status}
                value={status}
                className={counts.status[status] ? undefined : "text-slate-400"}
              >
                {status} ({counts.status[status] ?? 0})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="locationFilter"
            className="mb-2 block text-sm font-medium text-slate-700"
          >
            Location
          </label>
          <select
            id="locationFilter"
            value={selectedLocation}
            onChange={(event) => setSelectedLocation(event.target.value)}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">ทุกสถานที่ ({counts.location[""]})</option>
            {filterOptions.locations.map((location) => (
              <option key={location} value={location} className={counts.location[location] ? undefined : "text-slate-400"}>
                {location} ({counts.location[location] ?? 0})
              </option>
            ))}
            {filterOptions.hasUnlocated && (
              <option value="__none__" className={counts.location.__none__ ? undefined : "text-slate-400"}>
                ยังไม่ระบุ Location ({counts.location.__none__ ?? 0})
              </option>
            )}
          </select>
        </div>

        <div>
          <label
            htmlFor="holderFilter"
            className="mb-2 block text-sm font-medium text-slate-700"
          >
            การครอบครอง
          </label>
          <select
            id="holderFilter"
            value={selectedHolder}
            onChange={(event) => setSelectedHolder(event.target.value)}
            className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">ทั้งหมด ({counts.holder[""]})</option>
            <option value="assigned" className={counts.holder.assigned ? undefined : "text-slate-400"}>
              มีผู้ครอบครอง ({counts.holder.assigned})
            </option>
            <option value="shared" className={counts.holder.shared ? undefined : "text-slate-400"}>
              ส่วนกลาง ({counts.holder.shared})
            </option>
            <option value="unassigned" className={counts.holder.unassigned ? undefined : "text-slate-400"}>
              ยังไม่มีผู้ครอบครอง ({counts.holder.unassigned})
            </option>
          </select>
        </div>
      </div>
      </div>

      {/* ==========================================
          จำนวนรายการหลังกรอง
      ========================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 text-sm text-slate-500">
        <span>
          พบ <strong className="font-semibold text-slate-800">{sortedAssets.length}</strong>{" "}
          จาก {assets.length} รายการ
        </span>

        {/* แสดงว่าตอนนี้กำลังเรียงอะไร */}
        <div className="flex items-center gap-3">
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
              ใช้ {activeFilterCount} Filter
            </span>
          )}
        <span className="text-xs text-slate-400">
          Sort: {sortConfig.key}{" "}
          {sortConfig.direction === "asc"
            ? "↑"
            : "↓"}
        </span>
        </div>
      </div>

      {/* มือถือไม่มีหัวตารางให้กด จึงมีตัวเลือก Sort แยกเพื่อคงความสามารถเดิม */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-slate-200 p-4 md:hidden">
        <select
          aria-label="เรียง Asset ตาม"
          value={sortConfig.key}
          onChange={(event) =>
            setSortConfig((previous) => ({
              ...previous,
              key: event.target.value,
            }))
          }
          className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
        >
          <option value="asset_code">เรียงตามรหัสทรัพย์สิน</option>
          <option value="asset_type">เรียงตามประเภท</option>
          <option value="serial_number">เรียงตาม Serial Number</option>
          <option value="current_holder">เรียงตามผู้ครอบครอง</option>
          <option value="location">เรียงตาม Location</option>
          <option value="status">เรียงตามสถานะ</option>
          <option value="received_date">เรียงตามวันที่รับเข้า</option>
        </select>
        <button
          type="button"
          onClick={() =>
            setSortConfig((previous) => ({
              ...previous,
              direction: previous.direction === "asc" ? "desc" : "asc",
            }))
          }
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700"
          aria-label="สลับทิศทางการเรียง"
        >
          {sortConfig.direction === "asc" ? "น้อย → มาก" : "มาก → น้อย"}
        </button>
      </div>

      {/* Card view อ่านง่ายกว่า Table บนมือถือและแตะเปิด Detail ได้ทั้งใบ */}
      <div className="divide-y divide-slate-100 md:hidden">
        {sortedAssets.map((asset) => (
          <div key={asset.id} className="relative">
          <Link
            href={`/assets/${asset.id}`}
            className="block p-4 transition active:bg-blue-50"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-blue-700">
                  {asset.asset_code}
                </p>
                <p className="mt-1 break-words font-mono text-sm font-medium text-slate-800">
                  {asset.serial_number || "-"}
                </p>
              </div>
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
                  statusColors[asset.status] || "bg-gray-100 text-gray-700"
                }`}
              >
                {asset.status || "-"}
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">ประเภท</dt>
                <dd className="mt-0.5 break-words text-slate-700">{asset.asset_type || "-"}{asset.asset_subtype && <span className="block text-xs text-slate-500">{asset.asset_subtype}</span>}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Brand / Model</dt>
                <dd className="mt-0.5 break-words text-slate-700">
                  <AssetSpecs asset={asset}>{[asset.brand, asset.model].filter(Boolean).join(" / ") || "-"}</AssetSpecs>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">ผู้ครอบครอง</dt>
                <dd className="mt-0.5 break-words text-slate-700">{holderLabel(asset)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Location</dt>
                <dd className="mt-0.5 break-words text-slate-700">{asset.location || "-"}</dd>
              </div>
              <div className="col-span-2 pr-12">
                <dt className="text-xs text-slate-500">วันที่รับเข้า</dt>
                <dd className="mt-0.5 text-slate-700">{asset.received_date || "-"}</dd>
              </div>
            </dl>
          </Link>
          <div className="px-4 pb-4" onClick={(event) => event.stopPropagation()}>
            <AssetPhotoPreview key={asset.photo_id ?? "no-photo"} assetId={asset.id} assetCode={asset.asset_code} photoId={asset.photo_id} />
          </div>
          <AssetNote notes={asset.notes} assetCode={asset.asset_code} className="absolute bottom-4 right-4" />
          </div>
        ))}
      </div>

      {/* ==========================================
          ASSET TABLE
      ========================================== */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1280px] text-left text-sm">
          <thead className="bg-slate-50">
            <tr>
              <SortableHeader
                {...sortableHeaderProps}
                label="รหัสทรัพย์สิน"
                sortKey="asset_code"
              />

              <th
                scope="col"
                className="whitespace-nowrap px-5 py-4 text-xs font-semibold text-slate-500"
              >
                รูป
              </th>

              <SortableHeader
                {...sortableHeaderProps}
                label="ประเภทอุปกรณ์"
                sortKey="asset_type"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="Serial Number"
                sortKey="serial_number"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="ยี่ห้อ / รุ่น"
                sortKey="brand_model"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="ผู้ครอบครอง"
                sortKey="current_holder"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="Location"
                sortKey="location"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="สถานะ"
                sortKey="status"
              />

              <SortableHeader
                {...sortableHeaderProps}
                label="วันที่รับเข้า"
                sortKey="received_date"
              />
            </tr>
          </thead>

          <tbody>
            {/* ==========================================
                สร้างแถวจากข้อมูลที่ผ่าน:
                Search
                Filter
                Sort
            ========================================== */}
            {sortedAssets.map((asset) => (
              <tr
                key={asset.id}
                className="cursor-pointer border-t border-slate-100 transition hover:bg-blue-50/50"

                // คลิกตรงไหนของแถวก็เปิด Detail ของ Asset นั้น
                onClick={() =>
                  router.push(
                    `/assets/${asset.id}`
                  )
                }
              >
                {/* รหัสทรัพย์สิน */}
                <td className="whitespace-nowrap px-5 py-5 font-semibold text-slate-900">
                  <div className="flex items-center gap-2">
                  {/* ลิงก์จริงรองรับคีย์บอร์ดและเปิดแท็บใหม่ได้
                      แม้ทั้งแถวจะคลิกได้ */}
                  <Link
                    href={`/assets/${asset.id}`}
                    onClick={(event) =>
                      event.stopPropagation()
                    }
                    className="rounded hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500"
                  >
                    {asset.asset_code}
                  </Link>
                  <AssetNote notes={asset.notes} assetCode={asset.asset_code} />
                  </div>
                </td>

                <td className="px-5 py-5">
                  <AssetPhotoPreview key={asset.photo_id ?? "no-photo"} assetId={asset.id} assetCode={asset.asset_code} photoId={asset.photo_id} />
                </td>

                {/* ประเภท */}
                <td className="px-5 py-5 text-slate-700">
                  {asset.asset_type || "-"}
                  {asset.asset_subtype && <span className="block text-xs text-slate-500">{asset.asset_subtype}</span>}
                </td>

                {/* Serial Number */}
                <td className="px-5 py-5 text-slate-700">
                  <span className="font-mono">
                    {asset.serial_number || "-"}
                  </span>
                </td>

                {/* ยี่ห้อ / รุ่น */}
                <td className="px-5 py-5 text-slate-700">
                  <AssetSpecs asset={asset}>
                    {asset.brand || "-"}
                    {asset.model ? ` / ${asset.model}` : ""}
                  </AssetSpecs>
                </td>

                {/* ผู้ครอบครองปัจจุบัน */}
                <td className="px-5 py-5 text-slate-700">
                  {holderLabel(asset)}
                </td>

                {/* สถานที่ */}
                <td className="px-5 py-5 text-slate-700">
                  {asset.location || "-"}
                </td>

                {/* สถานะ */}
                <td className="px-5 py-5 text-slate-700">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium ${
                      statusColors[
                        asset.status
                      ] ||
                      "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {asset.status || "-"}
                  </span>
                </td>

                {/* วันที่รับเข้า */}
                <td className="whitespace-nowrap px-5 py-5 text-slate-700">
                  {asset.received_date ||
                    "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ==========================================
          ไม่พบข้อมูล
      ========================================== */}
      {sortedAssets.length === 0 && (
        <div className="p-8 text-center">
          <p className="font-medium text-slate-700">ไม่พบ Asset ที่ตรงกับเงื่อนไข</p>
          <p className="mt-1 text-sm text-slate-500">
            ลองเปลี่ยนคำค้นหาหรือยกเลิก Filter บางรายการ
          </p>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              ล้าง Filter ทั้งหมด
            </button>
          )}
        </div>
      )}
    </div>
  );
}
