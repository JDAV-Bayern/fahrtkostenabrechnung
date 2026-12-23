import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

// DTO Interfaces
export interface FeedbackDTO {
  id: string;
  course_id: string;
  course_name: string;
  teamers: string[];
  surveyJson: Record<string, unknown>;
  feedback_result_count: number;
  is_deleted: boolean;
}

export interface FeedbackCreateDTO {
  course_id: string;
  course_name: string;
  teamers: string[];
}

export interface FeedbackRecordDTO {
  id: string;
  feedback_id: string;
  feedback: unknown;
}

export interface FeedbackRecordCreateDTO {
  feedback_id: string;
  feedback: unknown;
  correlation_id?: string;
}

export interface FeedbackTeamersUpdateDTO {
  teamers: string[];
}

export interface FeedbackAccessTokenDTO {
  id: string;
  token: string;
  course_id: string;
  role: string;
  used: number;
  teamer_name: string | undefined;
}

export interface SingleMobilityRecordDTO {
  course_id: string;
  mean_of_transport: string;
  /** null for car-pool passengers, whose km are reported by the driver */
  distance: number | null;
  excuse: string | null;
}

export interface CourseMobilityStatisticsDTO {
  course_id: string;
  course_name: string;
  total_mobility_records: number;
  /** km per mean of transport, without car-pool passengers */
  total_per_mean_of_transport: Record<string, number>;
  count_per_mean_of_transport: Record<string, number>;
  /** estimated people per car, null if no driver responded */
  average_car_occupancy: number | null;
}

export interface MobilityStatisticsDTO {
  total_mobility_records: number;
  total_courses: number;
  /** km per mean of transport, without car-pool passengers */
  total_per_mean_of_transport: Record<string, number>;
  count_per_mean_of_transport: Record<string, number>;
  /** estimated people per car, null if no driver responded */
  average_car_occupancy: number | null;
  courses: CourseMobilityStatisticsDTO[];
  all_records: SingleMobilityRecordDTO[];
}

@Injectable({
  providedIn: 'root',
})
export class FeedbackService {
  private baseUrl = environment.backendUrl;
  http = inject(HttpClient);

  /**
   * Retrieve all feedback entries.
   * @returns List of all feedback entries.
   */
  listFeedbacks(includeDeleted = false): Observable<FeedbackDTO[]> {
    const params = new HttpParams().set('include_deleted', includeDeleted);
    return this.http.get<FeedbackDTO[]>(`${this.baseUrl}/feedback/`, {
      params,
    });
  }

  /**
   * Soft delete a feedback entry. Records and tokens are kept, so it can be restored.
   * @param feedbackId The ID of the feedback to delete.
   */
  deleteFeedback(feedbackId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/feedback/${feedbackId}`);
  }

  /**
   * Restore a soft-deleted feedback entry.
   * @param feedbackId The ID of the feedback to restore.
   * @returns The restored feedback entry.
   */
  restoreFeedback(feedbackId: string): Observable<FeedbackDTO> {
    return this.http.post<FeedbackDTO>(
      `${this.baseUrl}/feedback/${feedbackId}/restore`,
      {},
    );
  }

  /**
   * Retrieves a single feedback by token.
   * @param token Access token with 'get_feedback' role.
   * @returns The feedback entry associated with the token or null.
   */
  getFeedbackByToken(token: string): Observable<FeedbackDTO> {
    const params = new HttpParams().set('token', token);
    return this.http.get<FeedbackDTO>(`${this.baseUrl}/feedback/by-token`, {
      params,
    });
  }
  /**
   *  Retrieve a single feedback by course ID, using the authenticated user's permissions.
   * @param courseId The ID of the course to retrieve feedback for.
   * @returns The feedback entry associated with the course ID.
   */
  getFeedbackByCourseId(courseId: string): Observable<FeedbackDTO> {
    const params = new HttpParams().set('course_id', courseId);
    return this.http.get<FeedbackDTO>(`${this.baseUrl}/feedback/by-course-id`, {
      params,
    });
  }

  /**
   * Create a new feedback entry.
   * @param feedbackCreateDTO The feedback data to create.
   * @param token Access token with 'give_feedback' role.
   * @returns The created feedback entry.
   */
  createFeedback(
    feedbackCreateDTO: FeedbackCreateDTO,
  ): Observable<FeedbackDTO> {
    return this.http.post<FeedbackDTO>(
      `${this.baseUrl}/feedback/`,
      feedbackCreateDTO,
    );
  }

  /**
   * Retrieve all feedback records for a specific feedback ID.
   * @param feedbackId The ID of the feedback to retrieve records for.
   * @param token Access token with 'get_feedback' role.
   * @returns A list of feedback records.
   */
  listFeedbackRecords(token: string): Observable<FeedbackRecordDTO[]> {
    const params = new HttpParams().set('token', token);
    return this.http.get<FeedbackRecordDTO[]>(
      `${this.baseUrl}/feedback/by-token/records`,
      { params },
    );
  }

  /**
   * Create a new feedback record.
   * @param feedbackRecordDTO The feedback record data to create.
   * @param token Access token with 'give_feedback' role.
   * @returns The created feedback record.
   */
  createFeedbackRecordByToken(
    feedbackRecordDTO: FeedbackRecordCreateDTO,
    token: string,
  ): Observable<FeedbackRecordDTO> {
    const params = new HttpParams().set('token', token);
    return this.http.post<FeedbackRecordDTO>(
      `${this.baseUrl}/feedback/by-token`,
      feedbackRecordDTO,
      { params },
    );
  }

  /**
   * Create a new feedback record.
   *
   * @param feedbackRecordDTO The feedback record data to create.
   * @param courseId The ID of the course to associate with the feedback record.
   * @returns The created feedback record.
   */
  createFeedbackRecord(
    feedbackRecordDTO: FeedbackRecordCreateDTO,
    courseId: string,
  ): Observable<FeedbackRecordDTO> {
    return this.http.post<FeedbackRecordDTO>(
      `${this.baseUrl}/feedback/by-course-id`,
      feedbackRecordDTO,
      { params: new HttpParams().set('course_id', courseId) },
    );
  }

  /**
   * Retrieve all feedback access tokens for a specific feedback ID.
   * @param feedbackId The ID of the feedback to retrieve tokens for.
   * @returns A list of feedback access tokens.
   */
  listFeedbackTokens(feedbackId: string): Observable<FeedbackAccessTokenDTO[]> {
    return this.http.get<FeedbackAccessTokenDTO[]>(
      `${this.baseUrl}/feedback/${feedbackId}/tokens`,
    );
  }

  /**
   * Create a new feedback access token.
   * @param feedbackId The ID of the feedback to create a token for.
   * @param role Role for the token. Must be either 'give_feedback' or 'get_feedback'.
   * @returns The created feedback access token.
   */
  createFeedbackToken(
    feedbackId: string,
    role: string,
    teamer_name?: string,
  ): Observable<FeedbackAccessTokenDTO> {
    return this.http.post<FeedbackAccessTokenDTO>(
      `${this.baseUrl}/feedback/${feedbackId}/tokens`,
      { role, teamer_name },
    );
  }

  /**
   * Delete a feedback access token.
   * @param tokenId The ID of the token to delete.
   * @returns Observable<void>
   */
  deleteFeedbackToken(tokenId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/feedback/tokens/${tokenId}`);
  }

  /**
   * Update teamers for a feedback entry.
   * @param feedbackId The ID of the feedback to update.
   * @param teamers List of teamer names.
   * @returns The updated feedback entry.
   */
  updateFeedbackTeamers(
    feedbackId: string,
    teamers: string[],
  ): Observable<FeedbackDTO> {
    const payload: FeedbackTeamersUpdateDTO = { teamers };
    return this.http.put<FeedbackDTO>(
      `${this.baseUrl}/feedback/${feedbackId}/teamers`,
      payload,
    );
  }

  /**
   * Retrieve aggregated mobility statistics from all feedback records.
   * Admins receive the full per-course breakdown and individual records
   * (including excuses); other callers receive k-anonymized data.
   * @returns Aggregated mobility statistics including totals per transport mode and per course.
   */
  getMobilityStatistics(): Observable<MobilityStatisticsDTO> {
    return this.http.get<MobilityStatisticsDTO>(
      `${this.baseUrl}/feedback/mobility-statistics`,
    );
  }
}
