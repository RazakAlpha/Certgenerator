import { Component, input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface StudentData {
  name: string;
  program: string;
  date: string;
  class: string;
  indexNumber: string;
  serialNumber: string;
}

export interface RenderConfig {
  nameTop: number;
  bodyTop: number;
  bodyWidth: number;
  indexTop: number;
  indexLeft: number;
  serialBottom: number;
  serialCurve: number;
}

@Component({
  selector: 'app-certificate-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="certificate-container relative overflow-hidden text-slate-900"
         [class.bg-white]="!pdfExportOverlay()"
         [style.backgroundImage]="pdfExportOverlay() ? 'none' : bgUrl()"
         style="width: 210mm; height: 297mm; background-size: cover; background-position: center;">

      @if (!bgImage() && !pdfExportOverlay()) {
        <div class="absolute inset-0 flex flex-col items-center justify-center opacity-10 pointer-events-none p-10 border-8 border-double border-slate-300">
          <h1 class="text-4xl font-serif text-center mb-10">INSTITUTION NAME</h1>
          <div class="w-full h-px bg-slate-400 my-10"></div>
          <p class="text-2xl font-serif italic">This is to certify that</p>
          <div class="h-20"></div>
          <p>has completed the program...</p>
        </div>
        <div class="absolute top-2 right-2 bg-red-100 text-red-800 text-xs px-2 py-1 rounded">
          Preview Mode (No Background Image)
        </div>
      }

      <!-- Name: Centered, Red, Bold, Uppercase -->
      <div class="absolute w-full text-center px-10"
           [style.top.%]="config().nameTop">
        <h2 class="text-[32pt] font-bold text-[#c00000] uppercase tracking-wide font-sans leading-none">
          {{ student().name }}
        </h2>
      </div>

      <!-- Main Body Text Block (template-driven) -->
      <div class="absolute flex flex-col items-center text-center font-serif text-slate-900"
           [style.top.%]="config().bodyTop"
           [style.width.%]="config().bodyWidth"
           [style.left.%]="(100 - config().bodyWidth) / 2"
           style="font-size: 16pt; line-height: 1.6;">
        @for (line of renderedBodyLines(); track $index) {
          <div [innerHTML]="line"></div>
        }
      </div>

      <!-- Index Number -->
      <div class="absolute font-bold text-slate-900 text-[14pt] font-sans tracking-wide"
           [style.top.%]="config().indexTop"
           [style.left.%]="config().indexLeft">
        {{ student().indexNumber }}
      </div>

      <!-- Serial Number (Curved) -->
      <div class="absolute w-full flex justify-center"
           [style.bottom.%]="config().serialBottom">
        <svg width="595" height="150" viewBox="0 0 595 150" class="overflow-visible">
          <defs>
            <path id="curvePath" [attr.d]="serialPath()" />
          </defs>
          <text font-family="monospace" font-size="14" font-weight="bold" fill="#000" letter-spacing="2">
            <textPath href="#curvePath" startOffset="50%" text-anchor="middle">
              {{ student().serialNumber }}
            </textPath>
          </text>
        </svg>
      </div>

    </div>
  `,
  styles: [`
    .certificate-container {
      box-shadow: 0 0 15px rgba(0,0,0,0.1);
    }
    @media print {
      .certificate-container {
        box-shadow: none;
        border: none;
        page-break-after: always;
      }
    }
  `]
})
export class CertificatePreviewComponent {
  student = input.required<StudentData>();
  institutionName = input.required<string>();
  bgImage = input<string | null>(null);
  /** When true, omit preview-only watermark and use transparent background (PDF overlay under printed bg). */
  pdfExportOverlay = input(false);
  config = input.required<RenderConfig>();
  bodyTemplate = input<string>('');

  bgUrl = computed(() => this.bgImage() ? `url(${this.bgImage()})` : 'none');

  serialPath = computed(() => {
    const strength = this.config().serialCurve;
    const controlY = 120 - strength;
    return `M 147.5,120 Q 297.5,${controlY} 447.5,120`;
  });

  /**
   * Processes the body template:
   * 1. Substitutes {{placeholder}} tokens with student data values
   * 2. Splits by newline into separate paragraph lines
   * 3. Converts **bold text** markers into <strong> HTML tags
   */
  renderedBodyLines = computed(() => {
    const template = this.bodyTemplate();
    const s = this.student();

    if (!template.trim()) return [];

    const substituted = template
      .replace(/\{\{name\}\}/gi, s.name ?? '')
      .replace(/\{\{program\}\}/gi, s.program ?? '')
      .replace(/\{\{class\}\}/gi, s.class ?? '')
      .replace(/\{\{date\}\}/gi, s.date ?? '')
      .replace(/\{\{indexNumber\}\}/gi, s.indexNumber ?? '')
      .replace(/\{\{serialNumber\}\}/gi, s.serialNumber ?? '');

    return substituted
      .split('\n')
      .map(line => line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>'));
  });
}
