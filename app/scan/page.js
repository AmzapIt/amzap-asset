import { redirect } from 'next/navigation';

// เมนูสแกน QR / เพิ่มรูป ถูกเอาออกแล้ว (ป้ายใหม่ไม่มี QR) · เพิ่มรูปได้ที่หน้า Asset ของแต่ละเครื่อง
// เก็บ URL เดิมไว้พาไปหน้ารายการ Asset เพื่อไม่ให้ลิงก์ที่บันทึกไว้เจอหน้า error
export default function ScanPage() {
  redirect('/assets');
}
