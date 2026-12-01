'use client';

import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { aiService, type AiReportAttachment } from '../../services/ai.service';

const fmtSize = (bytes: number) => {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const AIReportAttachmentCard: React.FC<{ attachment: AiReportAttachment }> = ({ attachment }) => {
  const [downloading, setDownloading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const isExcel = attachment.fileType === 'xlsx';

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    setErrMsg(null);
    try {
      await aiService.downloadReport(attachment);
    } catch (err: any) {
      setErrMsg(err?.message || 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-2 rounded-xl bg-[#F2F8F5] border border-[#CDE7D6] p-2.5 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            isExcel ? 'bg-[#087C35] text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {isExcel ? <FileSpreadsheet className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#182820] truncate">{attachment.fileName}</p>
          <p className="text-[10.5px] text-[#68766F]">
            {isExcel ? 'Excel Report' : 'PDF Document'} • {fmtSize(attachment.fileSize)}
          </p>
          {errMsg && <p className="text-[10px] text-rose-600 font-medium">{errMsg}</p>}
        </div>
      </div>

      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#E8F5EC] text-[#065D35] border border-[#95D5B2] text-[11px] font-bold flex items-center gap-1 shrink-0 transition cursor-pointer disabled:opacity-50"
      >
        {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        <span>{downloading ? 'Saving' : 'Download'}</span>
      </button>
    </div>
  );
};
