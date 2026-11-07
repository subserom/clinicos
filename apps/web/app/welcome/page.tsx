import AuthShell from '../components/auth/shell';
import styles from '../components/auth/auth.module.css';
export default function WelcomePage() {
  return (
    <AuthShell>
      <section className={styles.welcome}>
        <h1>مساحة عمل عيادتك</h1>
        <p>ClinicOS مساحة عمل عيادتك لتنظيم المرضى والدور اليومي والكشوفات والمتابعة والحسابات.</p>
        <a className={styles.submit} href="/login">
          تسجيل الدخول
        </a>
        <small>
          حسابات العيادات تُجهّز من إدارة المنصة.
          <br />
          إذا عندك دعوة للانضمام إلى فريق عيادة، افتح <a href="/join">صفحة قبول الدعوة</a>.
        </small>
      </section>
    </AuthShell>
  );
}
