'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="ui-card" role="alert" style={{ margin: 24 }}>
      <h1>تعذّر تحميل مساحة المجمع</h1>
      <p>تحقق من الاتصال وحاول مجدداً.</p>
      <button className="ui-button" onClick={reset}>
        إعادة المحاولة
      </button>
    </main>
  );
}
