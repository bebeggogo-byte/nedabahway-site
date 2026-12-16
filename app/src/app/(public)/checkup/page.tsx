import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { CheckupForm } from "./CheckupForm";

export const metadata: Metadata = {
  title: "홈페이지 검색·AI 노출 간이 진단",
  description: "홈페이지 주소를 넣으면 네이버·구글·AI에 어떻게 읽히는지 쉬운 말로 알려 드립니다.",
};

export default function CheckupPage() {
  return (
    <>
      <Nav />
      <main id="main" className="page page--narrow">
        <div className="kicker">무료 간이 진단</div>
        <h1 className="h1" style={{ marginTop: 12 }}>
          우리 홈페이지, 검색과 AI에 어떻게 보일까요?
        </h1>
        <p className="lead" style={{ marginTop: 12 }}>
          주소를 넣으면 첫 화면을 읽고 먼저 고칠 3가지를 바로 알려 드립니다. 정밀 보고서는 강사 확인 후 이메일로
          보내드립니다.
        </p>
        <CheckupForm />
      </main>
      <Footer />
    </>
  );
}
