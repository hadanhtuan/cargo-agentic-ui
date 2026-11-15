import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export interface Config {
  readonly aiServerUrl: string;
  readonly agUiUrl: string;
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  private readonly http = inject(HttpClient);

  private _aiServerUrl = 'http://localhost:3001';
  private _agUiUrl = 'http://localhost:3001/ag-ui/exceptionAgent';

  get aiServerUrl(): string {
    return this._aiServerUrl;
  }

  get agUiUrl(): string {
    return this._agUiUrl;
  }

  async load(configPath = '/config.json'): Promise<void> {
    const config = await firstValueFrom(this.http.get<Config>(configPath));
    this._aiServerUrl = config.aiServerUrl;
    this._agUiUrl = config.agUiUrl;
  }
}
