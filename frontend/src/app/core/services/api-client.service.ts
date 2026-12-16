import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiResponse, normalizePaginationMeta } from '../models/api.models';

export type QueryParams = Record<string, string | number | boolean | null | undefined>;
export type RequestHeaders = Record<string, string>;

function withNormalizedMeta<T>(res: ApiResponse<T>): ApiResponse<T> {
  if (!res || typeof res !== 'object' || !res.meta) {
    return res;
  }
  return {
    ...res,
    meta: normalizePaginationMeta(res.meta),
  };
}

/**
 * Centralized typed HTTP client for the NUST HMS backend (`/api/v1`).
 * Components must never hardcode URLs or call HttpClient directly.
 */
@Injectable({ providedIn: 'root' })
export class ApiClientService {
  private readonly http = inject(HttpClient);

  get<T>(
    endpoint: string,
    params?: QueryParams,
    headers?: RequestHeaders,
  ): Observable<ApiResponse<T>> {
    return this.http
      .get<ApiResponse<T>>(endpoint, {
        params: this.buildParams(params),
        headers: this.buildHeaders(headers),
      })
      .pipe(map(withNormalizedMeta));
  }

  getBlob(
    endpoint: string,
    params?: QueryParams,
    headers?: RequestHeaders,
  ): Observable<Blob> {
    return this.http.get(endpoint, {
      params: this.buildParams(params),
      headers: this.buildHeaders(headers),
      responseType: 'blob',
    });
  }

  post<T, B = unknown>(
    endpoint: string,
    body: B,
    headers?: RequestHeaders,
  ): Observable<ApiResponse<T>> {
    return this.http
      .post<ApiResponse<T>>(endpoint, body, {
        headers: this.buildHeaders(headers),
      })
      .pipe(map(withNormalizedMeta));
  }

  put<T, B = unknown>(
    endpoint: string,
    body: B,
    headers?: RequestHeaders,
  ): Observable<ApiResponse<T>> {
    return this.http
      .put<ApiResponse<T>>(endpoint, body, {
        headers: this.buildHeaders(headers),
      })
      .pipe(map(withNormalizedMeta));
  }

  patch<T, B = unknown>(
    endpoint: string,
    body: B,
    headers?: RequestHeaders,
  ): Observable<ApiResponse<T>> {
    return this.http
      .patch<ApiResponse<T>>(endpoint, body, {
        headers: this.buildHeaders(headers),
      })
      .pipe(map(withNormalizedMeta));
  }

  delete<T>(endpoint: string, headers?: RequestHeaders): Observable<ApiResponse<T>> {
    return this.http
      .delete<ApiResponse<T>>(endpoint, {
        headers: this.buildHeaders(headers),
      })
      .pipe(map(withNormalizedMeta));
  }

  private buildParams(params?: QueryParams): HttpParams {
    let httpParams = new HttpParams();
    if (!params) {
      return httpParams;
    }

    for (const [key, value] of Object.entries(params)) {
      if (value !== null && value !== undefined && value !== '') {
        httpParams = httpParams.set(key, String(value));
      }
    }
    return httpParams;
  }

  private buildHeaders(headers?: RequestHeaders): HttpHeaders | undefined {
    return headers ? new HttpHeaders(headers) : undefined;
  }
}
