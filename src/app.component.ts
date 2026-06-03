import {
  Component,
  signal,
  computed,
  effect,
  viewChildren,
  ElementRef,
  inject,
  EnvironmentInjector,
  createComponent,
  ComponentRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CertificatePreviewComponent, StudentData, RenderConfig } from './certificate-preview.component';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

export interface BodyPreset {
  id: string;
  name: string;
  template: string;
  isBuiltIn: boolean;
}

const BUILT_IN_PRESETS: BodyPreset[] = [
  {
    id: 'rm',
    name: 'Registered Midwifery (RM)',
    isBuiltIn: true,
    template: `having pursued the prescribed course of study, and having passed the required examinations by **May 31, 2023** has been awarded by the college a **Diploma** in **Registered Midwifery** with **{{class}}** (class).
Giving under our hands this **{{date}}**`
  },
  {
    id: 'nac',
    name: 'Nurse Assistant Clinical (NAC)',
    isBuiltIn: true,
    template: `having pursued the prescribed course of study, and having passed the required examinations by **May 31, 2023** has been awarded by the college a **Certificate** of training in **Nurse Assistant Clinical**.
Giving under our hands this **{{date}}**`
  },
  {
    id: 'rgn',
    name: 'Registered General Nursing (RGN)',
    isBuiltIn: true,
    template: `having pursued the prescribed course of study, and having passed the required examinations by **May 31, 2023** has been awarded by the college a **Diploma** in **Registered General Nursing** with **{{class}}** (class).
Giving under our hands this **{{date}}**`
  },
  {
    id: 'em-pnnm',
    name: 'EM / PNNM',
    isBuiltIn: true,
    template: `having pursued the prescribed course of study, and having passed the required examinations by **May 31, 2023** has been awarded by the college a **Diploma** in **Registered Midwifery (EM/PNNM)** with **{{class}}** (class).
Giving under our hands this **{{date}}**`
  }
];

const DEFAULT_STUDENTS: StudentData[] = [
  {
    name: "MWINE EVANS",
    program: "Nurse Assistant",
    date: "13th, December 2020",
    class: "PASS",
    indexNumber: "RNAC311418",
    serialNumber: "100020183114"
  },
  {
    name: "ADAM SMITH",
    program: "Nurse Assistant",
    date: "15th, January 2021",
    class: "DISTINCTION",
    indexNumber: "RNAC311500",
    serialNumber: "100020184000"
  }
];

// Placeholders listed here so they can be displayed as literal text in the template

type PdfGenPhase = 'idle' | 'rendering' | 'packing' | 'saving';

interface ExportStageContext {
  host: HTMLElement;
  componentRef: ComponentRef<CertificatePreviewComponent>;
}

interface PreparedBackgroundImage {
  data: Uint8Array;
  format: string;
}

const EXPORT_CONCURRENCY = 3;
const PREVIEW_LIMIT = 20;

interface PdfProgressState {
  current: number;
  total: number;
  phase: PdfGenPhase;
  studentName: string;
}

const PLACEHOLDER_KEYS = [
  { key: '{{name}}', desc: 'Student name' },
  { key: '{{program}}', desc: 'Program' },
  { key: '{{class}}', desc: 'Class / Grade' },
  { key: '{{date}}', desc: 'Award date' },
  { key: '{{indexNumber}}', desc: 'Index No.' },
  { key: '{{serialNumber}}', desc: 'Serial No.' },
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, CertificatePreviewComponent],
  template: `
    <div class="min-h-screen flex flex-col md:flex-row font-sans">
      
      <!-- Sidebar / Controls (Hidden on print) -->
      <aside class="no-print w-full md:w-96 bg-white border-r border-slate-200 p-6 flex flex-col gap-6 shadow-sm z-10 overflow-y-auto h-screen sticky top-0">
        <div>
          <h1 class="text-2xl font-bold text-slate-800 mb-2">Transcript Gen</h1>
          <p class="text-slate-500 text-sm">Upload a blank template and paste student data to batch generate transcripts.</p>
        </div>

        <!-- Step 1: Template -->
        <div class="space-y-3">
          <h2 class="font-semibold text-slate-700 flex items-center gap-2">
            <span class="bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs">1</span>
            Upload Template
          </h2>
          <div class="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center hover:bg-slate-50 transition-colors relative">
            <input type="file" (change)="onFileSelected($event)" accept="image/*" class="absolute inset-0 opacity-0 cursor-pointer w-full h-full">
            <div class="pointer-events-none">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-8 w-8 mx-auto text-slate-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p class="text-sm text-slate-600">Click to upload blank image</p>
            </div>
          </div>
          @if (!bgImageSrc()) {
            <div class="bg-yellow-50 text-yellow-800 text-xs p-2 rounded">
              Please upload the blank certificate image to see the result.
            </div>
          }
        </div>

        <!-- Step 2: Institution Info -->
        <div class="space-y-3">
          <h2 class="font-semibold text-slate-700 flex items-center gap-2">
            <span class="bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs">2</span>
            Institution Name
          </h2>
          <input 
            type="text" 
            [ngModel]="institutionName()"
            (ngModelChange)="institutionName.set($event)"
            class="w-full p-2 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            placeholder="e.g. Nursing and Midwifery Training College"
          >
        </div>

        <!-- Step 3: Student Data -->
        <div class="space-y-3">
          <h2 class="font-semibold text-slate-700 flex items-center gap-2">
            <span class="bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs">3</span>
            Student Data (JSON)
          </h2>
          <textarea 
            class="w-full min-h-[200px] p-3 border border-slate-300 rounded-md font-mono text-xs focus:ring-2 focus:ring-blue-500 outline-none resize-y"
            [ngModel]="jsonInput()"
            (ngModelChange)="jsonInput.set($event)"
            placeholder='[{"name": "...", ...}]'
          ></textarea>
          @if (jsonError()) {
            <p class="text-red-500 text-xs">{{ jsonError() }}</p>
          }
          <div class="text-xs text-slate-400">
            Parsed: {{ parsedStudents().length }} students
          </div>
        </div>

        <!-- Step 4: Body Text Template -->
        <div class="space-y-3 border-t border-slate-100 pt-4">
          <h2 class="font-semibold text-slate-700 flex items-center gap-2">
            <span class="bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs">4</span>
            Body Text Template
          </h2>

          <!-- Preset Selector Row -->
          <div class="flex gap-2 items-center">
            <select
              [ngModel]="selectedPresetId()"
              (ngModelChange)="applyPreset($event)"
              class="flex-1 p-2 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"
            >
              <option value="">— Custom / Unsaved —</option>
              <optgroup label="Built-in Presets">
                @for (preset of builtInPresets; track preset.id) {
                  <option [value]="preset.id">{{ preset.name }}</option>
                }
              </optgroup>
              @if (customPresets().length > 0) {
                <optgroup label="My Presets">
                  @for (preset of customPresets(); track preset.id) {
                    <option [value]="preset.id">{{ preset.name }}</option>
                  }
                </optgroup>
              }
            </select>

            @if (selectedPresetId() && !isBuiltIn(selectedPresetId())) {
              <button
                (click)="deleteCustomPreset(selectedPresetId())"
                title="Delete this preset"
                class="p-2 text-red-500 hover:bg-red-50 rounded border border-red-200 transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            }
          </div>

          <!-- Template Editor -->
          <textarea
            [ngModel]="bodyTemplate()"
            (ngModelChange)="onBodyTemplateChange($event)"
            class="w-full min-h-[140px] p-3 border border-slate-300 rounded-md font-mono text-xs focus:ring-2 focus:ring-blue-500 outline-none resize-y leading-relaxed"
            [placeholder]="bodyTemplatePlaceholder"
            spellcheck="false"
          ></textarea>

          <!-- Placeholder Reference -->
          <div class="bg-slate-50 rounded p-2 text-xs space-y-1">
            <p class="font-semibold text-slate-600 mb-1">Available placeholders</p>
            <div class="flex flex-wrap gap-1">
              @for (ph of placeholders; track ph.key) {
                <span class="bg-white border border-slate-200 rounded px-1.5 py-0.5 font-mono text-blue-700 cursor-pointer hover:bg-blue-50 transition-colors" title="{{ ph.desc }}" (click)="insertPlaceholder(ph.key)">{{ ph.key }}</span>
              }
            </div>
            <p class="text-slate-400 mt-1">Wrap text with **double asterisks** for <strong>bold</strong>. Click a placeholder to copy it.</p>
          </div>

          <!-- Save as Preset -->
          @if (!showSavePreset()) {
            <button (click)="showSavePreset.set(true)" class="w-full py-1.5 text-sm border border-slate-300 rounded hover:bg-slate-50 text-slate-600 transition-colors">
              + Save current as preset…
            </button>
          } @else {
            <div class="flex gap-2 items-center">
              <input
                type="text"
                [ngModel]="newPresetName()"
                (ngModelChange)="newPresetName.set($event)"
                placeholder="Preset name (e.g. RGN 2024)"
                class="flex-1 p-2 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                (keydown.enter)="saveCurrentAsPreset()"
                (keydown.escape)="showSavePreset.set(false)"
              >
              <button (click)="saveCurrentAsPreset()" class="px-3 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 transition-colors">Save</button>
              <button (click)="showSavePreset.set(false)" class="px-3 py-2 text-slate-500 text-sm rounded hover:bg-slate-100 transition-colors">✕</button>
            </div>
          }
        </div>

        <!-- Step 5: Calibration -->
        <div class="space-y-4 border-t border-slate-100 pt-4">
          <h2 class="font-semibold text-slate-700 flex items-center gap-2">
            <span class="bg-blue-100 text-blue-700 w-6 h-6 rounded-full flex items-center justify-center text-xs">5</span>
            Fine-tune Positions
          </h2>
          
          <div class="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <label class="col-span-2">Name Top (%)
              <input type="range" min="0" max="100" step="0.1" [value]="nameTop()" (input)="updateConfig(nameTop, $event)" class="w-full">
            </label>
            
            <label>Body Text Top (%)
              <input type="range" min="0" max="100" step="0.1" [value]="bodyTop()" (input)="updateConfig(bodyTop, $event)" class="w-full">
            </label>
            <label>Body Width (%)
              <input type="range" min="20" max="100" step="1" [value]="bodyWidth()" (input)="updateConfig(bodyWidth, $event)" class="w-full">
            </label>

            <label>Index Top (%)
              <input type="range" min="0" max="100" step="0.1" [value]="indexTop()" (input)="updateConfig(indexTop, $event)" class="w-full">
            </label>
            <label>Index Left (%)
              <input type="range" min="0" max="100" step="0.1" [value]="indexLeft()" (input)="updateConfig(indexLeft, $event)" class="w-full">
            </label>

            <label>Serial Curve (0-200)
              <input type="range" min="0" max="200" step="1" [value]="serialCurve()" (input)="updateConfig(serialCurve, $event)" class="w-full">
            </label>
            <label>Serial Bottom (%)
              <input type="range" min="0" max="100" step="0.1" [value]="serialBottom()" (input)="updateConfig(serialBottom, $event)" class="w-full">
            </label>
          </div>

          @if (isGenerating()) {
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div class="flex justify-between items-center gap-2">
                <span class="text-xs font-medium text-slate-700">{{ progressLabel() }}</span>
                <button type="button" (click)="cancelGeneration()" class="text-xs font-medium text-red-600 hover:underline shrink-0">
                  Cancel
                </button>
              </div>
              <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  class="h-full bg-blue-600 transition-[width] duration-150 ease-out rounded-full"
                  [style.width.%]="progressBarPercent()"
                ></div>
              </div>
              @if (progress().phase === 'rendering' && progress().studentName) {
                <p class="text-xs text-slate-500 truncate" [title]="progress().studentName">{{ progress().studentName }}</p>
              }
            </div>
          }

          <div class="flex flex-col gap-3">
            <button (click)="print()" class="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg shadow-sm transition-all border border-slate-300">
              Print (Browser Dialog)
            </button>

            <button (click)="downloadSinglePDF()" [disabled]="isGenerating() || parsedStudents().length === 0" class="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold rounded-lg shadow transition-all">
              Download Single PDF
            </button>

            <button (click)="downloadBulkPDFs()" [disabled]="isGenerating() || parsedStudents().length === 0" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-semibold rounded-lg shadow transition-all">
              Download as ZIP (Individual PDFs)
            </button>
          </div>
        </div>
      </aside>

      <!-- Main Preview Area -->
      <main class="flex-1 bg-slate-200 p-8 overflow-y-auto flex flex-col items-center gap-8 print-area">
        
        @for (student of previewStudents(); track $index) {
          <div class="print:break-after-page shadow-2xl print:shadow-none bg-white relative">
            <app-certificate-preview
              [student]="student"
              [institutionName]="institutionName()"
              [bgImage]="bgImageSrc()"
              [bodyTemplate]="bodyTemplate()"
              [config]="{
                nameTop: nameTop(),
                bodyTop: bodyTop(),
                bodyWidth: bodyWidth(),
                indexTop: indexTop(),
                indexLeft: indexLeft(),
                serialBottom: serialBottom(),
                serialCurve: serialCurve()
              }"
            ></app-certificate-preview>
          </div>
        }

        @if (parsedStudents().length > previewLimit && !previewShowAll()) {
          <button
            type="button"
            (click)="previewShowAll.set(true)"
            class="no-print py-2 px-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50 shadow-sm transition-colors"
          >
            Show all {{ parsedStudents().length }} students
          </button>
        }
        @if (previewShowAll() && parsedStudents().length > previewLimit) {
          <button
            type="button"
            (click)="previewShowAll.set(false)"
            class="no-print py-2 px-4 bg-white border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50 shadow-sm transition-colors"
          >
            Show first {{ previewLimit }} only
          </button>
        }

        @if (parsedStudents().length === 0) {
          <div class="text-slate-500 mt-20">No student data to display.</div>
        }
      </main>

      <div
        #exportStage
        aria-hidden="true"
        class="no-print"
        style="position: fixed; left: -100000px; top: 0; width: 210mm; height: 297mm; pointer-events: none; overflow: hidden;"
      ></div>
      <div
        #exportStage
        aria-hidden="true"
        class="no-print"
        style="position: fixed; left: -100000px; top: 0; width: 210mm; height: 297mm; pointer-events: none; overflow: hidden;"
      ></div>
      <div
        #exportStage
        aria-hidden="true"
        class="no-print"
        style="position: fixed; left: -100000px; top: 0; width: 210mm; height: 297mm; pointer-events: none; overflow: hidden;"
      ></div>
    </div>
  `,
  styles: []
})
export class AppComponent {
  // Expose to template
  readonly builtInPresets = BUILT_IN_PRESETS;
  readonly placeholders = PLACEHOLDER_KEYS;
  readonly bodyTemplatePlaceholder = 'Type the body text with placeholders like {{name}}, {{class}}, {{date}}…';

  // State
  bgImageSrc = signal<string | null>(null);
  jsonInput = signal<string>(JSON.stringify(DEFAULT_STUDENTS, null, 2));
  parsedStudents = signal<StudentData[]>(DEFAULT_STUDENTS);
  
  institutionName = signal<string>("Nursing and Midwifery Training College, Gushegu");

  // Body template preset system
  bodyTemplate = signal<string>(BUILT_IN_PRESETS[0].template);
  selectedPresetId = signal<string>(BUILT_IN_PRESETS[0].id);
  customPresets = signal<BodyPreset[]>([]);
  showSavePreset = signal<boolean>(false);
  newPresetName = signal<string>('');

  // Layout controls (percentages)
  nameTop = signal(38);
  bodyTop = signal(55);
  bodyWidth = signal(80);
  indexTop = signal(84);
  indexLeft = signal(28);
  serialBottom = signal(11);
  serialCurve = signal(90);
  
  jsonError = signal<string | null>(null);
  isGenerating = signal(false);
  progress = signal<PdfProgressState>({
    current: 0,
    total: 0,
    phase: 'idle',
    studentName: ''
  });
  cancelRequested = signal(false);
  previewShowAll = signal(false);

  readonly previewLimit = PREVIEW_LIMIT;
  readonly exportStages = viewChildren<ElementRef<HTMLDivElement>>('exportStage');
  private readonly envInjector = inject(EnvironmentInjector);

  allPresets = computed(() => [...BUILT_IN_PRESETS, ...this.customPresets()]);
  previewStudents = computed(() => {
    const all = this.parsedStudents();
    if (this.previewShowAll() || all.length <= PREVIEW_LIMIT) {
      return all;
    }
    return all.slice(0, PREVIEW_LIMIT);
  });

  constructor() {
    this.loadSettings();

    effect((onCleanup) => {
      const input = this.jsonInput();
      const timer = setTimeout(() => {
        try {
          const data = JSON.parse(input);
          if (Array.isArray(data)) {
            this.parsedStudents.set(data);
            this.jsonError.set(null);
          } else {
            this.jsonError.set('JSON must be an array of student objects.');
          }
        } catch (e) {
          this.jsonError.set((e as Error).message);
        }
      }, 300);
      onCleanup(() => clearTimeout(timer));
    });

    effect(() => {
      this.saveSettings();
    });
  }

  loadSettings() {
    const saved = localStorage.getItem('transcript-gen-settings');
    if (saved) {
      try {
        const config = JSON.parse(saved);
        if (config.institutionName !== undefined) this.institutionName.set(config.institutionName);
        if (config.nameTop !== undefined) this.nameTop.set(config.nameTop);
        if (config.bodyTop !== undefined) this.bodyTop.set(config.bodyTop);
        if (config.bodyWidth !== undefined) this.bodyWidth.set(config.bodyWidth);
        if (config.indexTop !== undefined) this.indexTop.set(config.indexTop);
        if (config.indexLeft !== undefined) this.indexLeft.set(config.indexLeft);
        if (config.serialBottom !== undefined) this.serialBottom.set(config.serialBottom);
        if (config.serialCurve !== undefined) this.serialCurve.set(config.serialCurve);
        if (config.bodyTemplate !== undefined) this.bodyTemplate.set(config.bodyTemplate);
        if (config.selectedPresetId !== undefined) this.selectedPresetId.set(config.selectedPresetId);
        if (Array.isArray(config.customPresets)) this.customPresets.set(config.customPresets);
      } catch (e) {
        console.error('Failed to load settings', e);
      }
    }
  }

  saveSettings() {
    const config = {
      institutionName: this.institutionName(),
      nameTop: this.nameTop(),
      bodyTop: this.bodyTop(),
      bodyWidth: this.bodyWidth(),
      indexTop: this.indexTop(),
      indexLeft: this.indexLeft(),
      serialBottom: this.serialBottom(),
      serialCurve: this.serialCurve(),
      bodyTemplate: this.bodyTemplate(),
      selectedPresetId: this.selectedPresetId(),
      customPresets: this.customPresets()
    };
    localStorage.setItem('transcript-gen-settings', JSON.stringify(config));
  }

  applyPreset(id: string) {
    const preset = this.allPresets().find(p => p.id === id);
    if (preset) {
      this.bodyTemplate.set(preset.template);
      this.selectedPresetId.set(id);
    } else {
      this.selectedPresetId.set('');
    }
  }

  onBodyTemplateChange(value: string) {
    this.bodyTemplate.set(value);
    // Mark as unsaved custom if the text no longer matches any preset
    const matched = this.allPresets().find(p => p.template === value);
    this.selectedPresetId.set(matched ? matched.id : '');
  }

  isBuiltIn(id: string): boolean {
    return BUILT_IN_PRESETS.some(p => p.id === id);
  }

  saveCurrentAsPreset() {
    const name = this.newPresetName().trim();
    if (!name) return;
    const id = `custom-${Date.now()}`;
    const newPreset: BodyPreset = {
      id,
      name,
      template: this.bodyTemplate(),
      isBuiltIn: false
    };
    this.customPresets.update(list => [...list, newPreset]);
    this.selectedPresetId.set(id);
    this.newPresetName.set('');
    this.showSavePreset.set(false);
  }

  deleteCustomPreset(id: string) {
    if (this.isBuiltIn(id)) return;
    this.customPresets.update(list => list.filter(p => p.id !== id));
    if (this.selectedPresetId() === id) {
      this.selectedPresetId.set('');
    }
  }

  insertPlaceholder(key: string) {
    navigator.clipboard?.writeText(key).catch(() => {});
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.bgImageSrc.set(e.target?.result as string);
      };
      reader.readAsDataURL(input.files[0]);
    }
  }

  cancelGeneration(): void {
    this.cancelRequested.set(true);
  }

  progressLabel(): string {
    const p = this.progress();
    switch (p.phase) {
      case 'idle':
        return '';
      case 'rendering':
        return p.total > 0 ? `Rendering ${p.current + 1} / ${p.total}` : 'Rendering…';
      case 'packing':
        return `Packing ZIP — ${p.current}%`;
      case 'saving':
        return 'Saving…';
      default:
        return '';
    }
  }

  progressBarPercent(): number {
    const p = this.progress();
    if (p.phase === 'idle') return 0;
    if (p.phase === 'saving') return 100;
    if (p.phase === 'packing') return Math.min(100, p.current);
    if (p.phase === 'rendering' && p.total > 0) {
      return Math.min(100, Math.round(((p.current + 1) / p.total) * 100));
    }
    return 0;
  }

  print() {
    window.print();
  }

  private getRenderConfig(): RenderConfig {
    return {
      nameTop: this.nameTop(),
      bodyTop: this.bodyTop(),
      bodyWidth: this.bodyWidth(),
      indexTop: this.indexTop(),
      indexLeft: this.indexLeft(),
      serialBottom: this.serialBottom(),
      serialCurve: this.serialCurve()
    };
  }

  private detectBgFormat(bgSrc: string): string {
    const formatMatch = bgSrc.match(/^data:image\/(png|jpeg|jpg|webp);/i);
    return formatMatch ? formatMatch[1].toUpperCase().replace('JPG', 'JPEG') : 'JPEG';
  }

  private async prepareBackgroundImage(bgSrc: string | null): Promise<PreparedBackgroundImage | null> {
    if (!bgSrc) {
      return null;
    }

    const response = await fetch(bgSrc);
    const buffer = await response.arrayBuffer();
    return {
      data: new Uint8Array(buffer),
      format: this.detectBgFormat(bgSrc)
    };
  }

  private getExportStageElements(): ElementRef<HTMLDivElement>[] {
    const stages = this.exportStages();
    if (!stages || stages.length < EXPORT_CONCURRENCY) {
      throw new Error('Export stages not ready');
    }
    return stages.slice(0, EXPORT_CONCURRENCY) as ElementRef<HTMLDivElement>[];
  }

  private createExportStageContexts(stageRefs: ElementRef<HTMLDivElement>[]): ExportStageContext[] {
    return stageRefs.map((stageRef) => {
      const host = stageRef.nativeElement;
      const componentRef = createComponent(CertificatePreviewComponent, {
        environmentInjector: this.envInjector,
        hostElement: host
      });

      componentRef.setInput('institutionName', this.institutionName());
      componentRef.setInput('bgImage', null);
      componentRef.setInput('bodyTemplate', this.bodyTemplate());
      componentRef.setInput('config', this.getRenderConfig());

      return { host, componentRef };
    });
  }

  private destroyExportStageContexts(contexts: ExportStageContext[]): void {
    for (const ctx of contexts) {
      ctx.componentRef.destroy();
    }
  }

  private canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('canvas.toBlob returned null'));
      }, 'image/png');
    });
  }

  private async renderStudentToCanvas(
    student: StudentData,
    pdfExportOverlay: boolean,
    ctx: ExportStageContext
  ): Promise<HTMLCanvasElement> {
    const { host, componentRef } = ctx;

    componentRef.setInput('student', student);
    componentRef.setInput('pdfExportOverlay', pdfExportOverlay);
    componentRef.setInput('bodyTemplate', this.bodyTemplate());
    componentRef.setInput('config', this.getRenderConfig());
    componentRef.changeDetectorRef.detectChanges();

    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const certEl = host.querySelector('.certificate-container') as HTMLElement | null;
    if (!certEl) {
      throw new Error('Certificate container not found');
    }

    const originalShadow = certEl.style.boxShadow;
    certEl.style.boxShadow = 'none';

    try {
      return await html2canvas(certEl, {
        scale: 2,
        backgroundColor: pdfExportOverlay ? null : '#ffffff',
        useCORS: true,
        logging: false
      });
    } finally {
      certEl.style.boxShadow = originalShadow;
    }
  }

  private addBackgroundToPdf(pdf: jsPDF, background: PreparedBackgroundImage | null): void {
    if (!background) {
      return;
    }

    pdf.addImage(background.data, background.format, 0, 0, 210, 297, 'bgImage', 'FAST');
  }

  async downloadSinglePDF() {
    const students = this.parsedStudents();
    if (students.length === 0) return;

    this.isGenerating.set(true);
    this.cancelRequested.set(false);
    const background = await this.prepareBackgroundImage(this.bgImageSrc());
    const pdfExportOverlay = !!background;
    this.progress.set({
      current: 0,
      total: students.length,
      phase: 'rendering',
      studentName: students[0]?.name ?? ''
    });

    let stageContexts: ExportStageContext[] = [];
    const stageRefs = this.getExportStageElements();

    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      let completed = 0;
      stageContexts = this.createExportStageContexts(stageRefs);

      for (let i = 0; i < students.length; i += EXPORT_CONCURRENCY) {
        if (this.cancelRequested()) {
          return;
        }

        const batch = students.slice(i, i + EXPORT_CONCURRENCY);
        this.progress.set({
          current: completed,
          total: students.length,
          phase: 'rendering',
          studentName: batch[0]?.name ?? ''
        });

        const overlayResults = await Promise.all(
          batch.map((student, idx) =>
            this.renderStudentToCanvas(student, pdfExportOverlay, stageContexts[idx]).then(async (canvas) => {
              const blob = await this.canvasToPngBlob(canvas);
              return new Uint8Array(await blob.arrayBuffer());
            })
          )
        );

        for (let j = 0; j < batch.length; j++) {
          if (completed > 0) {
            pdf.addPage();
          }

          this.addBackgroundToPdf(pdf, background);
          pdf.addImage(overlayResults[j], 'PNG', 0, 0, 210, 297, undefined, 'FAST');
          completed++;
        }
      }

      if (this.cancelRequested()) {
        return;
      }

      this.progress.update((p) => ({ ...p, phase: 'saving', studentName: '' }));
      pdf.save('all_transcripts.pdf');
    } catch (error) {
      if ((error as Error)?.message === 'Cancelled') {
        return;
      }
      console.error('Error generating PDF:', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      this.destroyExportStageContexts(stageContexts);
      this.isGenerating.set(false);
      this.progress.set({ current: 0, total: 0, phase: 'idle', studentName: '' });
      this.cancelRequested.set(false);
    }
  }

  async downloadBulkPDFs() {
    const students = this.parsedStudents();
    if (students.length === 0) return;

    this.isGenerating.set(true);
    this.cancelRequested.set(false);
    const background = await this.prepareBackgroundImage(this.bgImageSrc());
    const pdfExportOverlay = !!background;
    this.progress.set({
      current: 0,
      total: students.length,
      phase: 'rendering',
      studentName: students[0]?.name ?? ''
    });

    const stageRefs = this.getExportStageElements();
    let stageContexts: ExportStageContext[] = [];

    try {
      const zip = new JSZip();
      let completed = 0;
      stageContexts = this.createExportStageContexts(stageRefs);

      for (let i = 0; i < students.length; i += EXPORT_CONCURRENCY) {
        if (this.cancelRequested()) {
          return;
        }

        const batch = students.slice(i, i + EXPORT_CONCURRENCY);
        this.progress.set({
          current: completed,
          total: students.length,
          phase: 'rendering',
          studentName: batch[0]?.name ?? ''
        });

        const batchResults = await Promise.all(
          batch.map(async (student, idx) => {
            const canvas = await this.renderStudentToCanvas(student, pdfExportOverlay, stageContexts[idx]);
            const blob = await this.canvasToPngBlob(canvas);
            const overlayBytes = new Uint8Array(await blob.arrayBuffer());
            return { student, overlayBytes };
          })
        );

        for (const { student, overlayBytes } of batchResults) {
          const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
          this.addBackgroundToPdf(pdf, background);
          pdf.addImage(overlayBytes, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

          const pdfBlob = pdf.output('blob');
          const safeName = student.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
          zip.file(`${safeName}_transcript.pdf`, pdfBlob);
          completed++;
        }
      }

      if (this.cancelRequested()) {
        return;
      }

      this.progress.set({ current: 0, total: 100, phase: 'packing', studentName: '' });

      const content = await zip.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: 1 }
        },
        (meta) => {
          this.progress.set({
            current: Math.round(meta.percent ?? 0),
            total: 100,
            phase: 'packing',
            studentName: ''
          });
        }
      );

      if (this.cancelRequested()) {
        return;
      }

      this.progress.update((p) => ({ ...p, phase: 'saving', studentName: '' }));
      saveAs(content, 'transcripts.zip');
    } catch (error) {
      if ((error as Error)?.message === 'Cancelled') {
        return;
      }
      console.error('Error generating PDFs:', error);
      alert('Failed to generate PDFs. Please try again.');
    } finally {
      this.destroyExportStageContexts(stageContexts);
      this.isGenerating.set(false);
      this.progress.set({ current: 0, total: 0, phase: 'idle', studentName: '' });
      this.cancelRequested.set(false);
    }
  }

  updateConfig(signalToUpdate: any, event: Event) {
    const val = Number((event.target as HTMLInputElement).value);
    signalToUpdate.set(val);
  }
}
