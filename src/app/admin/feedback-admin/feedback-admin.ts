import { CommonModule } from '@angular/common';
import {
  ApplicationRef,
  Component,
  computed,
  createComponent,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { Router } from '@angular/router';
import jsPDF from 'jspdf';
import { catchError, of } from 'rxjs';
import {
  FeedbackAccessTokenDTO,
  FeedbackDTO,
  FeedbackService,
} from 'src/app/feedback/feedback-service';
import { Course, CourseService } from 'src/app/shared/course-service';
import { Button } from 'src/app/shared/ui/button';
import { environment } from 'src/environments/environment';
import { QrPdfViewComponent } from './qr-pdf-view/qr-pdf-view.component';
const MIME_TYPE_PDF = 'application/pdf';
const SORT_COLLATOR = new Intl.Collator('de', { numeric: true });
/** Upper bound for autocomplete suggestions, keeps the overlay responsive. */
const MAX_COURSE_SUGGESTIONS = 50;

@Component({
  selector: 'jdav-feedback-admin',
  standalone: true,
  imports: [Button, CommonModule, FormsModule, MatAutocompleteModule],
  templateUrl: './feedback-admin.html',
  styleUrl: './feedback-admin.css',
})
export class FeedbackAdmin implements OnInit {
  router = inject(Router);
  feedbackService: FeedbackService = inject(FeedbackService);
  courseService = inject(CourseService);
  appRef: ApplicationRef = inject(ApplicationRef);
  feedbacks = signal<FeedbackDTO[]>([]);
  selectedFeedback = signal<FeedbackDTO | null>(null);
  tokens = signal<FeedbackAccessTokenDTO[]>([]);
  newTokenRole = 'give_feedback';
  newTokenTeamer = '';

  newFeedbackCourseId = '';
  newFeedbackCourseName = '';
  newFeedbackTeamers = '';

  /**
   * All courses from the API, loaded once when the form opens. Suggestions
   * are limited to the current and upcoming booking cycles and to courses
   * without a feedback.
   */
  courses = signal<Course[]>([]);
  coursesLoaded = false;
  courseQuery = signal<string>('');
  /** Name filled in from a course, so a manually typed name is never overwritten. */
  private autoFilledCourseName = '';

  filteredCourses = computed<Course[]>(() => {
    const terms = this.courseQuery()
      .trim()
      .toLocaleLowerCase('de')
      .split(/\s+/);
    const currentYear = new Date().getFullYear();
    // Deleted feedbacks do not count, so a course can get a new one.
    const coursesWithFeedback = new Set(
      this.feedbacks()
        .filter((feedback) => !feedback.is_deleted)
        .map((feedback) => feedback.course_id.trim().toLocaleLowerCase('de')),
    );
    return this.courses()
      .filter((course) => Number(course.booking_cycle) >= currentYear)
      .filter(
        (course) =>
          !coursesWithFeedback.has(course.code.toLocaleLowerCase('de')),
      )
      .filter((course) => {
        const haystack = `${course.code} ${course.title}`.toLocaleLowerCase(
          'de',
        );
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, MAX_COURSE_SUGGESTIONS);
  });

  showTeamersEditor = signal<boolean>(false);
  editTeamersText = '';

  loading = signal<boolean>(false);
  error = signal<string | null>(null);
  showCreateForm = signal<boolean>(false);

  showDeleted = signal<boolean>(false);
  searchTerm = signal<string>('');
  sortDirection = signal<'asc' | 'desc'>('asc');

  deletedCount = computed(
    () => this.feedbacks().filter((feedback) => feedback.is_deleted).length,
  );

  /** Feedbacks after the deleted filter and search, sorted by course id. */
  visibleFeedbacks = computed<FeedbackDTO[]>(() => {
    const terms = this.searchTerm().trim().toLocaleLowerCase('de').split(/\s+/);
    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    return this.feedbacks()
      .filter((feedback) => this.showDeleted() || !feedback.is_deleted)
      .filter((feedback) => {
        const haystack = [
          feedback.course_id,
          feedback.course_name,
          ...feedback.teamers,
        ]
          .join(' ')
          .toLocaleLowerCase('de');
        return terms.every((term) => haystack.includes(term));
      })
      .sort(
        (a, b) => direction * SORT_COLLATOR.compare(a.course_id, b.course_id),
      );
  });

  ngOnInit(): void {
    this.loadFeedbacks();
  }

  loadFeedbacks(): void {
    this.loading.set(true);
    this.error.set(null);
    this.feedbackService.listFeedbacks(true).subscribe({
      next: (feedbacks) => {
        this.feedbacks.set(feedbacks);
        this.loading.set(false);
      },
      error: (error) => {
        if (error.status === 401 || error.status === 403) {
          this.router.navigate(['/']);
        }
        this.error.set('Fehler beim Laden der Feedbacks: ' + error.message);
        this.loading.set(false);
      },
    });
  }

  selectFeedback(feedback: FeedbackDTO): void {
    if (this.selectedFeedback()?.id === feedback.id) {
      this.selectedFeedback.set(null);
      this.tokens.set([]);
      this.showTeamersEditor.set(false);
      this.editTeamersText = '';
      return;
    }

    this.selectedFeedback.set(feedback);
    this.newTokenTeamer = '';
    this.showTeamersEditor.set(false);
    this.editTeamersText = feedback.teamers.join(', ');
    this.tokens.set([]);
    if (!feedback.is_deleted) {
      this.loadTokens(feedback.id);
    }
  }

  toggleSortDirection(): void {
    this.sortDirection.update((direction) =>
      direction === 'asc' ? 'desc' : 'asc',
    );
  }

  deleteFeedback(feedback: FeedbackDTO): void {
    if (
      !confirm(
        `Feedback „${feedback.course_id} – ${feedback.course_name}“ löschen?\n\n` +
          'Die Links funktionieren danach nicht mehr. Du kannst das Feedback ' +
          'unter „Gelöschte anzeigen“ wiederherstellen.',
      )
    ) {
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.feedbackService.deleteFeedback(feedback.id).subscribe({
      next: () => {
        this.replaceFeedback({ ...feedback, is_deleted: true });
        this.selectedFeedback.set(null);
        this.tokens.set([]);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set('Fehler beim Löschen des Feedbacks: ' + error.message);
        this.loading.set(false);
      },
    });
  }

  restoreFeedback(feedback: FeedbackDTO): void {
    this.loading.set(true);
    this.error.set(null);
    this.feedbackService.restoreFeedback(feedback.id).subscribe({
      next: (restored) => {
        this.replaceFeedback(restored);
        this.selectedFeedback.set(null);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(
          'Fehler beim Wiederherstellen des Feedbacks: ' + error.message,
        );
        this.loading.set(false);
      },
    });
  }

  private replaceFeedback(updated: FeedbackDTO): void {
    this.feedbacks.update((feedbacks) =>
      feedbacks.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  loadTokens(feedbackId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.tokens.set([]);
    this.feedbackService.listFeedbackTokens(feedbackId).subscribe({
      next: (tokens) => {
        this.tokens.set(tokens);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set('Fehler beim Laden der Tokens: ' + error.message);
        this.loading.set(false);
      },
    });
  }

  createToken(): void {
    if (!this.selectedFeedback()) return;

    this.loading.set(true);
    this.error.set(null);
    const teamerName =
      this.newTokenRole === 'give_feedback'
        ? undefined
        : this.newTokenTeamer || undefined;
    this.feedbackService
      .createFeedbackToken(
        this.selectedFeedback()!.id,
        this.newTokenRole,
        teamerName,
      )
      .subscribe({
        next: (token) => {
          this.tokens.update((tokens) => [...tokens, token]);
          this.loading.set(false);
        },
        error: (error) => {
          this.error.set('Fehler beim Erstellen des Tokens: ' + error.message);
          this.loading.set(false);
        },
      });
  }

  deleteToken(tokenId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.feedbackService.deleteFeedbackToken(tokenId).subscribe({
      next: () => {
        this.tokens.update((tokens) =>
          tokens.filter(
            (token: FeedbackAccessTokenDTO) => token.id !== tokenId,
          ),
        );
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set('Fehler beim Löschen des Tokens: ' + error.message);
        this.loading.set(false);
      },
    });
  }

  toggleCreateForm(): void {
    this.showCreateForm.set(!this.showCreateForm());
    // Reset form fields when toggling
    if (!this.showCreateForm()) {
      this.resetCreateForm();
    } else {
      this.loadCourses();
    }
  }

  /**
   * Load the courses for autocompletion. The upstream API ignores the
   * booking_cycle filter and returns all bookable cycles at once, so a single
   * request is enough. Failures are ignored: the fields can always be filled
   * in by hand.
   */
  loadCourses(): void {
    if (this.coursesLoaded) {
      return;
    }
    this.coursesLoaded = true;
    this.courseService
      .allCourses()
      .pipe(catchError(() => of([] as Course[])))
      .subscribe((courses) => {
        const unique = new Map(courses.map((course) => [course.id, course]));
        this.courses.set(
          // Descending, so the newest courses come first.
          [...unique.values()].sort((a, b) =>
            SORT_COLLATOR.compare(b.code, a.code),
          ),
        );
      });
  }

  onCourseIdChange(value: string): void {
    this.newFeedbackCourseId = value;
    this.courseQuery.set(value);
  }

  onCourseSelected(event: MatAutocompleteSelectedEvent): void {
    const code = event.option.value as string;
    this.newFeedbackCourseId = code;
    this.courseQuery.set(code);
    const course = this.courses().find((candidate) => candidate.code === code);
    if (course) {
      this.fillCourseName(course);
    }
  }

  /** Fill the name when a known course number was typed by hand. */
  onCourseIdBlur(): void {
    const code = this.newFeedbackCourseId.trim().toLocaleLowerCase('de');
    const course = this.courses().find(
      (candidate) => candidate.code.toLocaleLowerCase('de') === code,
    );
    if (course) {
      this.newFeedbackCourseId = course.code;
      this.fillCourseName(course);
    }
  }

  private fillCourseName(course: Course): void {
    if (
      !this.newFeedbackCourseName ||
      this.newFeedbackCourseName === this.autoFilledCourseName
    ) {
      this.newFeedbackCourseName = course.title;
      this.autoFilledCourseName = course.title;
    }
  }

  resetCreateForm(): void {
    this.newFeedbackCourseId = '';
    this.newFeedbackCourseName = '';
    this.newFeedbackTeamers = '';
    this.courseQuery.set('');
    this.autoFilledCourseName = '';
    this.error.set(null);
  }

  createFeedback(): void {
    if (!this.newFeedbackCourseId || !this.newFeedbackCourseName) {
      this.error.set('Bitte füll alle Pflichtfelder aus.');
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    // Convert teamers string to array
    const teamersArray = this.newFeedbackTeamers
      .split(',')
      .map((teamer) => teamer.trim())
      .filter((teamer) => teamer.length > 0);

    const feedbackCreateDTO = {
      course_id: this.newFeedbackCourseId,
      course_name: this.newFeedbackCourseName,
      teamers: teamersArray,
    };

    this.feedbackService.createFeedback(feedbackCreateDTO).subscribe({
      next: (feedback) => {
        // Add the new feedback to the list
        this.feedbacks.update((feedbacks) => [...feedbacks, feedback]);
        this.loading.set(false);
        // Hide the form and reset it
        this.showCreateForm.set(false);
        this.resetCreateForm();
      },
      error: (error) => {
        this.error.set('Fehler beim Erstellen des Feedbacks: ' + error.message);
        this.loading.set(false);
      },
    });
  }

  feedbackLink(token: FeedbackAccessTokenDTO): string {
    return `${environment.origin}/${token.role === 'give_feedback' ? 'feedback' : 'feedback-ergebnisse'}?token=${token.token}`;
  }

  copyToClipboard(text: string): void {
    navigator.clipboard.writeText(text).catch((err) => {
      this.error.set('Fehler beim Kopieren in die Zwischenablage: ' + err);
    });
  }

  roleToGerman(role: string): string {
    switch (role) {
      case 'give_feedback':
        return 'Feedback geben';
      case 'get_feedback':
        return 'Ergebnisse ansehen';
      default:
        return role;
    }
  }

  tokenTeamerLabel(token: FeedbackAccessTokenDTO): string {
    if (token.teamer_name && token.teamer_name.trim()) {
      return `Teamer*in: ${token.teamer_name}`;
    }
    return 'Alle Teamer*innen';
  }

  onTokenRoleChange(role: string): void {
    this.newTokenRole = role;
    if (role === 'give_feedback') {
      this.newTokenTeamer = '';
    }
  }

  toggleTeamersEditor(): void {
    const next = !this.showTeamersEditor();
    this.showTeamersEditor.set(next);
    if (next && this.selectedFeedback()) {
      this.editTeamersText = this.selectedFeedback()!.teamers.join(', ');
    }
  }

  saveTeamers(): void {
    const feedback = this.selectedFeedback();
    if (!feedback) return;

    const teamersArray = this.editTeamersText
      .split(',')
      .map((teamer) => teamer.trim())
      .filter((teamer) => teamer.length > 0);

    this.loading.set(true);
    this.error.set(null);
    this.feedbackService
      .updateFeedbackTeamers(feedback.id, teamersArray)
      .subscribe({
        next: (updatedFeedback) => {
          this.replaceFeedback(updatedFeedback);
          this.selectedFeedback.set(updatedFeedback);
          this.editTeamersText = updatedFeedback.teamers.join(', ');
          this.showTeamersEditor.set(false);
          this.loading.set(false);
        },
        error: (error) => {
          this.error.set(
            'Fehler beim Aktualisieren der Teamer*innen: ' + error.message,
          );
          this.loading.set(false);
        },
      });
  }

  async downloadPdf(token: FeedbackAccessTokenDTO): Promise<void> {
    // create container
    const feedback = this.selectedFeedback();
    if (!feedback) return;

    const container = document.createElement('div');
    container.id = 'jdav-pdf-container';
    container.style.position = 'absolute';
    container.style.top = '-9999px';
    document.body.appendChild(container);

    // create component
    const compRef = createComponent(QrPdfViewComponent, {
      environmentInjector: this.appRef.injector,
    });
    container.appendChild(compRef.location.nativeElement);
    this.appRef.attachView(compRef.hostView);
    compRef.setInput('link', this.feedbackLink(token));
    compRef.setInput('courseName', feedback.course_name);
    compRef.setInput('courseId', feedback.course_id);
    compRef.setInput('qrCodeType', token.role);
    compRef.setInput('teamerName', token.teamer_name);
    await new Promise<void>((resolve) => {
      compRef.instance.fullyRendered.subscribe(async () => {
        const doc = new jsPDF({
          unit: 'pt',
          compress: true,
        });

        // Add the form content
        await doc.html(compRef.location.nativeElement, {
          autoPaging: true,
        });

        const fileURL = URL.createObjectURL(
          new Blob([new Uint8Array(doc.output('arraybuffer'))], {
            type: MIME_TYPE_PDF,
          }),
        );
        const fileName = `Feedback_QR_${feedback.course_id}_${this.roleToGerman(
          token.role,
        ).replace(/ /g, '_')}.pdf`;
        const link = document.createElement('a');
        link.href = fileURL;
        link.download = fileName;
        link.click();
        compRef.destroy();
        container.remove();
        resolve();
      });
    });
  }
}
