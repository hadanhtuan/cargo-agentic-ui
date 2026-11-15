import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ConfigService } from '../../shared/util-common/config-service';
import { type Order } from './order';

export interface EmailDraft {
  to: string;
  subject: string;
  body: string;
}

export interface SentEmail extends EmailDraft {
  orderId: string;
  sentAt: string;
}

@Injectable({ providedIn: 'root' })
export class OrderClient {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ConfigService);

  private url(path: string): string {
    return `${this.config.aiServerUrl}${path}`;
  }

  async loadOrders(): Promise<Order[]> {
    const response = await firstValueFrom(
      this.http.get<{ orders: Order[] }>(this.url('/orders')),
    );
    return response.orders;
  }

  async loadOrder(orderId: string): Promise<Order> {
    const response = await firstValueFrom(
      this.http.get<{ order: Order }>(
        this.url(`/orders/${encodeURIComponent(orderId)}`),
      ),
    );
    return response.order;
  }

  async undoRecovery(orderId: string): Promise<Order> {
    const response = await firstValueFrom(
      this.http.post<{ order: Order }>(
        this.url(`/orders/${encodeURIComponent(orderId)}/undo`),
        {},
      ),
    );
    return response.order;
  }

  async sendEmail(orderId: string, draft: EmailDraft): Promise<SentEmail> {
    const response = await firstValueFrom(
      this.http.post<{ email: SentEmail }>(
        this.url(`/orders/${encodeURIComponent(orderId)}/emails`),
        draft,
      ),
    );
    return response.email;
  }
}
